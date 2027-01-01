param($out, $script, $exe)
$i = New-Object -ComObject WindowsInstaller.Installer
function Call($o, $n, $a) { $o.GetType().InvokeMember($n, 'InvokeMethod', $null, $o, $a) }
$db = Call $i 'OpenDatabase' @($out, 3)
function Sql($q, $r) { $v = Call $db 'OpenView' @($q); if ($r) { Call $v 'Execute' @($r) } else { Call $v 'Execute' $null }; Call $v 'Close' $null }
Sql 'CREATE TABLE `Property` (`Property` CHAR(72) NOT NULL, `Value` LONGCHAR NOT NULL PRIMARY KEY `Property`)'
Sql 'CREATE TABLE `CustomAction` (`Action` CHAR(72) NOT NULL, `Type` SHORT NOT NULL, `Source` CHAR(72), `Target` CHAR(255) PRIMARY KEY `Action`)'
Sql 'CREATE TABLE `InstallExecuteSequence` (`Action` CHAR(72) NOT NULL, `Condition` CHAR(255), `Sequence` SHORT PRIMARY KEY `Action`)'
Sql 'CREATE TABLE `Binary` (`Name` CHAR(72) NOT NULL, `Data` OBJECT NOT NULL PRIMARY KEY `Name`)'
Sql "INSERT INTO ``Property`` (``Property``, ``Value``) VALUES ('TOOL', 'cmd.exe')"
Sql "INSERT INTO ``CustomAction`` (``Action``, ``Type``, ``Source``, ``Target``) VALUES ('Collect', 6, 'Helper', '')"
Sql "INSERT INTO ``CustomAction`` (``Action``, ``Type``, ``Source``, ``Target``) VALUES ('Greet', 50, 'TOOL', '/c echo hello [ProductName]> `"[TempFolder]greeting.txt`"')"
Sql "INSERT INTO ``CustomAction`` (``Action``, ``Type``, ``Source``, ``Target``) VALUES ('Clean', 50, 'TOOL', '/c echo bye')"
Sql "INSERT INTO ``Property`` (``Property``, ``Value``) VALUES ('ProductName', 'Demo')"
Sql "INSERT INTO ``InstallExecuteSequence`` (``Action``, ``Condition``, ``Sequence``) VALUES ('Collect', 'NOT Installed', 1500)"
Sql "INSERT INTO ``InstallExecuteSequence`` (``Action``, ``Condition``, ``Sequence``) VALUES ('Greet', 'NOT Installed', 1600)"
Sql "INSERT INTO ``InstallExecuteSequence`` (``Action``, ``Condition``, ``Sequence``) VALUES ('Clean', 'REMOVE=`"ALL`"', 1700)"
$r = Call $i 'CreateRecord' @(1)
Call $r 'SetStream' @(1, $script)
Sql "INSERT INTO ``Binary`` (``Name``, ``Data``) VALUES ('Helper', ?)" $r
Call $db 'Commit' $null
