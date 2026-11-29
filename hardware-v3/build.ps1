# Regenerates schematic, footprint and PCB from tools/netlist.py and tools/routes.py, then checks and exports fab files.
# -ExportOnly keeps adapter-v3.kicad_pcb as it is (after editing it in KiCad): it only runs ERC, DRC and the exports.
# Needs KiCad 10 and Python 3.
param([switch]$ExportOnly)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$kicad = "$env:LOCALAPPDATA\Programs\KiCad\10.0\bin"
$cli = "$kicad\kicad-cli.exe"
$kpy = "$kicad\python.exe"
$name = 'adapter-v3'

if (-not $ExportOnly) {
    python tools/gen_3d.py
    python tools/gen_fp.py
    python tools/gen_sch.py
}
& $cli sch erc -o erc.rpt --severity-all --exit-code-violations "$name.kicad_sch"
if ($LASTEXITCODE) { throw "ERC failed, see erc.rpt" }

if (-not $ExportOnly) {
    foreach ($step in 'place', 'route', 'finish') {
        & $kpy tools/gen_pcb.py $step
        if ($LASTEXITCODE) { throw "gen_pcb.py $step failed" }
    }
}
& $cli pcb drc -o drc.rpt --severity-all --schematic-parity --exit-code-violations "$name.kicad_pcb"
if ($LASTEXITCODE) { throw "DRC failed, see drc.rpt" }

Remove-Item -Recurse -Force fab -ErrorAction SilentlyContinue
New-Item -ItemType Directory fab/gerbers | Out-Null
$layers = 'F.Cu,In1.Cu,In2.Cu,B.Cu,F.Paste,B.Paste,F.SilkS,B.SilkS,F.Mask,B.Mask,Edge.Cuts'
& $cli pcb export gerbers -o fab/gerbers/ --layers $layers --subtract-soldermask --check-zones "$name.kicad_pcb"
& $cli pcb export drill -o fab/gerbers/ --format excellon --excellon-separate-th "$name.kicad_pcb"
& $cli pcb export pos -o "fab/$name-pos.csv" --format csv --units mm --side both --exclude-dnp "$name.kicad_pcb"
& $cli sch export bom -o "fab/$name-bom.csv" --fields 'Reference,Value,Footprint,${QUANTITY}' --group-by Value,Footprint --exclude-dnp "$name.kicad_sch"
Compress-Archive -Force -Path fab/gerbers/* -DestinationPath "fab/$name-gerbers.zip"
python tools/jlc_export.py
New-Item -ItemType Directory render -Force | Out-Null
& $cli sch export pdf -o "render/${name}_sch.pdf" "$name.kicad_sch"
$render = @('--quality', 'high', '--use-board-stackup-colors', "$name.kicad_pcb")
& $cli pcb render -o render/top.png --side top --width 1200 --height 1600 --zoom 0.9 @render
& $cli pcb render -o render/bottom.png --side bottom --width 1200 --height 1600 --zoom 0.9 @render
& $cli pcb render -o render/iso.png --width 1600 --height 1200 --perspective --rotate '-55,0,30' --zoom 0.8 --background opaque @render
& $cli pcb render -o render/iso-bottom.png --width 1600 --height 1200 --perspective --rotate '-125,0,30' --zoom 0.8 --background opaque @render
& $cli pcb render -o render/side.png --width 1600 --height 700 --rotate '-90,0,0' --zoom 1.8 @render
Remove-Item erc.rpt, drc.rpt -ErrorAction SilentlyContinue
