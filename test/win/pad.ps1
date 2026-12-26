# A plain text window for the test to type into. Everything typed is written to a file.
param([string]$File)
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object Windows.Forms.Form; $f.Text = 'Test pad'; $f.Width = 900; $f.Height = 400; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Left = 60; $f.Top = 60
$t = New-Object Windows.Forms.TextBox; $t.Multiline = $true; $t.Dock = 'Fill'; $t.Font = New-Object Drawing.Font('Nirmala UI', 18)
if (Test-Path "$File.start") { $t.Text = [IO.File]::ReadAllText("$File.start") }
$t.Add_TextChanged({ [IO.File]::WriteAllText($File, $t.Text) })
$f.Controls.Add($t); $f.Add_Shown({ $f.Activate(); $t.Focus(); $t.SelectAll(); [IO.File]::WriteAllText($File, $t.Text) })
[Windows.Forms.Application]::Run($f)
