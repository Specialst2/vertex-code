# Dot-source from the checkout to use its pinned tools in this shell only.
$vertexRoot = Split-Path -Parent $PSScriptRoot
$vertexManifest = Get-Content -Raw -LiteralPath (Join-Path $vertexRoot 'package.json') | ConvertFrom-Json
$vertexNodeVersion = $vertexManifest.engines.node
$vertexPnpmVersion = $vertexManifest.packageManager.Split('@')[-1]
$vertexTools = Join-Path $vertexRoot '.vertex-tools'
$vertexNodeBin = Join-Path $vertexTools 'node_modules\node\bin'
$vertexPnpmBin = Join-Path $vertexTools 'node_modules\.bin'
$vertexNode = Join-Path $vertexNodeBin 'node.exe'
$vertexPnpm = Join-Path $vertexTools 'node_modules\pnpm\package.json'
if (!(Test-Path -LiteralPath $vertexNode) -or
    !(Test-Path -LiteralPath $vertexPnpm) -or
    (& $vertexNode --version) -ne "v$vertexNodeVersion" -or
    (Get-Content -Raw -LiteralPath $vertexPnpm | ConvertFrom-Json).version -ne $vertexPnpmVersion) {
    npm.cmd install --prefix $vertexTools --no-audit --no-fund --no-save --no-package-lock "node@$vertexNodeVersion" "pnpm@$vertexPnpmVersion"
    if ($LASTEXITCODE -ne 0) { throw 'Vertex tool installation failed' }
}
$env:Path = "$vertexNodeBin;$vertexPnpmBin;$env:Path"
if ((node --version) -ne "v$vertexNodeVersion" -or (pnpm.cmd --version) -ne $vertexPnpmVersion) {
    throw 'Check the Node and pnpm versions in package.json'
}
Write-Output "Vertex shell ready with Node $vertexNodeVersion and pnpm $vertexPnpmVersion"
