#requires -Version 7.0
<#
.SYNOPSIS
    Mantém um túnel SSH local até um banco PostgreSQL remoto.

.DESCRIPTION
    Abre um encaminhamento de porta local (por padrão 127.0.0.1:15432) até o
    endpoint do banco no servidor remoto. Usado pelo plugin dsh-sql com a
    conexão "cloudpilot" (host 127.0.0.1, porta 15432).

    No VPS da CloudPilot o PostgreSQL roda em container rootless na rede
    "cloudpilot" e não publica porta no host; por isso existe o container
    "pg-tunnel" (alpine/socat) publicado em 127.0.0.1:15432. O destino do
    encaminhamento é 127.0.0.1:15432 do próprio VPS.

.PARAMETER LocalPort
    Porta local do túnel. Padrão: 15432.

.PARAMETER RemoteHost
    Endereço de destino visto pelo servidor SSH. Padrão: 127.0.0.1.

.PARAMETER RemotePort
    Porta de destino no servidor SSH. Padrão: 15432.

.PARAMETER SshHost
    Destino SSH. Padrão: admin@86.48.21.112.

.PARAMETER KeyPath
    Chave privada SSH. Padrão: ~/.ssh/id_ed25519_contabo.

.EXAMPLE
    pwsh -File scripts/ssh-tunnel-postgres.ps1
#>
[CmdletBinding()]
param(
    [int]$LocalPort = 15432,
    [string]$RemoteHost = '127.0.0.1',
    [int]$RemotePort = 15432,
    [string]$SshHost = 'admin@86.48.21.112',
    [string]$KeyPath = "$env:USERPROFILE\.ssh\id_ed25519_contabo"
)

$ErrorActionPreference = 'Stop'

function Test-PortOpen([string]$ComputerName, [int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $task = $client.ConnectAsync($ComputerName, $Port)
        return $task.Wait(1500) -and $client.Connected
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

if (-not (Test-Path -LiteralPath $KeyPath)) {
    throw "Chave SSH não encontrada: $KeyPath"
}

if (Test-PortOpen -ComputerName '127.0.0.1' -Port $LocalPort) {
    Write-Host "Túnel já ativo em 127.0.0.1:$LocalPort"
    exit 0
}

$ssh = Join-Path $env:WINDIR 'System32\OpenSSH\ssh.exe'
if (-not (Test-Path -LiteralPath $ssh)) {
    throw "ssh.exe não encontrado em $ssh"
}

$arguments = @(
    '-i', $KeyPath,
    '-N',
    '-o', 'BatchMode=yes',
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-L', "127.0.0.1:${LocalPort}:${RemoteHost}:${RemotePort}",
    $SshHost
)

$process = Start-Process -FilePath $ssh -ArgumentList $arguments -WindowStyle Hidden -PassThru
$deadline = (Get-Date).AddSeconds(15)
while ((Get-Date) -lt $deadline) {
    if (Test-PortOpen -ComputerName '127.0.0.1' -Port $LocalPort) {
        Write-Host "Túnel ativo em 127.0.0.1:$LocalPort -> ${RemoteHost}:${RemotePort} via $SshHost (pid $($process.Id))"
        exit 0
    }
    Start-Sleep -Milliseconds 500
}

throw "Não foi possível abrir o túnel em 127.0.0.1:$LocalPort (ssh pid $($process.Id))"
