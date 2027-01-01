Set files = CreateObject("Scripting.FileSystemObject")
Set log = files.CreateTextFile(files.GetSpecialFolder(2) & "\setup.log", True)
log.WriteLine "Setup started on " & Now
log.Close
