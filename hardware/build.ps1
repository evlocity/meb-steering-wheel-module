# Regenerates schematic, footprint and routed PCB from tools/netlist.py, then checks and exports fab files.
# -ExportOnly keeps the (hand-routed) adapter.kicad_pcb: it only runs DRC and the exports.
# Needs KiCad 10, Python 3, Java 25+ and Freerouting (FREEROUTING_JAR, default C:\Users\Windows\tools\freerouting.jar).
param([switch]$ExportOnly)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$kicad = "$env:LOCALAPPDATA\Programs\KiCad\10.0\bin"
$cli = "$kicad\kicad-cli.exe"
$kpy = "$kicad\python.exe"

if (-not $ExportOnly) {
    python tools/gen_fp.py
    python tools/gen_sch.py
}
& $cli sch erc -o erc.rpt --severity-all --exit-code-violations adapter.kicad_sch
if ($LASTEXITCODE) { throw "ERC failed, see erc.rpt" }

if ($ExportOnly) {
    & $cli pcb drc -o drc.rpt --severity-all --schematic-parity --exit-code-violations adapter.kicad_pcb
    if ($LASTEXITCODE) { throw "DRC failed, see drc.rpt" }
}
# Routing is not deterministic, so re-route until DRC is clean.
for ($try = 1; -not $ExportOnly; $try++) {
    & $kpy tools/gen_pcb.py place
    & $kpy tools/gen_pcb.py route
    if ($LASTEXITCODE) { throw "Routing failed" }
    & $kpy tools/gen_pcb.py finish
    & $cli pcb drc -o drc.rpt --severity-all --schematic-parity --exit-code-violations adapter.kicad_pcb
    if (-not $LASTEXITCODE) { break }
    if ($try -ge 3) { throw "DRC failed 3 times, see drc.rpt" }
}

Remove-Item -Recurse -Force fab -ErrorAction SilentlyContinue
New-Item -ItemType Directory fab/gerbers | Out-Null
& $cli pcb export gerbers -o fab/gerbers/ --layers F.Cu,B.Cu,F.Paste,F.SilkS,B.SilkS,F.Mask,B.Mask,Edge.Cuts --subtract-soldermask adapter.kicad_pcb
& $cli pcb export drill -o fab/gerbers/ --format excellon --excellon-separate-th adapter.kicad_pcb
& $cli pcb export pos -o fab/adapter-pos.csv --format csv --units mm --side front --exclude-dnp adapter.kicad_pcb
& $cli sch export bom -o fab/adapter-bom.csv --fields 'Reference,Value,Footprint,${QUANTITY}' --group-by Value,Footprint --exclude-dnp adapter.kicad_sch
Compress-Archive -Force -Path fab/gerbers/* -DestinationPath fab/adapter-gerbers.zip
python tools/jlc_export.py
& $cli sch export pdf -o render/adapter_sch.pdf adapter.kicad_sch
$render = @('--quality', 'high', '--use-board-stackup-colors', 'adapter.kicad_pcb')
& $cli pcb render -o render/top.png --side top --width 1600 --height 900 @render
& $cli pcb render -o render/bottom.png --side bottom --width 1600 --height 900 @render
& $cli pcb render -o render/iso.png --width 1600 --height 1000 --perspective --rotate '-50,0,35' --zoom 1.1 --background opaque @render
Remove-Item adapter.dsn, adapter.ses, erc.rpt, drc.rpt -ErrorAction SilentlyContinue
