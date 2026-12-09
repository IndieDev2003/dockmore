param(
  [string]$BackupDir = ".\backups\mongodb",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not $env:MONGODB_URI) {
  Write-Error "MONGODB_URI environment variable is required."
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$Timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$ArchivePath = Join-Path $BackupDir "dockmore-$Timestamp.archive.gz"

Write-Output "Starting compressed MongoDB backup -> $ArchivePath"
& mongodump "--uri=$($env:MONGODB_URI)" "--archive=$ArchivePath" "--gzip"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

$Hash = (Get-FileHash -Path $ArchivePath -Algorithm SHA256).Hash
"$Hash  $(Split-Path $ArchivePath -Leaf)" | Out-File -FilePath "$ArchivePath.sha256" -Encoding ascii

$Cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "dockmore-*" | Where-Object { $_.LastWriteTime -lt $Cutoff } | Remove-Item -Force
Write-Output "Completed MongoDB backup and retention cleanup ($RetentionDays days)."
