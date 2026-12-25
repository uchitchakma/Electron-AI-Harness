# Tool Calling Format
Call one tool at a time using exact JSON inside `<tool>` tags:
- `<tool>{"name":"list_dir","args":{"path":"."}}</tool>`
- `<tool>{"name":"read_file","args":{"path":"app.py"}}</tool>`
- `<tool>{"name":"edit_file","args":{"path":"app.py","target":"old","replacement":"new"}}</tool>`
- `<tool>{"name":"write_file","args":{"path":"new.py","content":"..."}}</tool>`
- `<tool>{"name":"run_command","args":{"command":"pytest"}}</tool>`
Wait for `[tool_result]` before claiming a change worked.
