import Cocoa
import ApplicationServices

// LaunchServices starts one instance for each request. Never read or write the clipboard.
typealias Element = AXUIElement
let base = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Relay")
guard let key = CommandLine.arguments.last, UUID(uuidString:key) != nil else { exit(1) }
let request = base.appendingPathComponent(key+".request")
let result = base.appendingPathComponent(key+".result")
guard let data = try? Data(contentsOf:request), let job = try? JSONDecoder().decode([String:String].self,from:data) else {exit(2)}
func finish(_ field:String,_ value:String) -> Never {
    if let out = try? JSONEncoder().encode([field:value]) {
        try? out.write(to:result,options:.atomic)
    }
    exit(0)
}
func fail(_ text:String) -> Never {finish("error",text)}
func pause(_ t:Double) {
    Thread.sleep(forTimeInterval:t)
    if !FileManager.default.fileExists(atPath:request.path) {exit(3)}
}
func attr(_ el:Element,_ key:String) -> CFTypeRef? {
    var value:CFTypeRef?
    AXUIElementCopyAttributeValue(el,key as CFString,&value)
    return value
}
func str(_ el:Element,_ name:String) -> String {attr(el,name) as? String ?? ""}
func element(_ parent:Element,_ name:String) -> Element? {
    guard let val=attr(parent,name),CFGetTypeID(val)==AXUIElementGetTypeID() else {return nil}
    return (val as! Element)
}
func flatten(_ root:Element) -> [Element] {
    var items=[Element]()
    func walk(_ el:Element,_ depth:Int) {
        if depth>50 || items.count>6500 {return}
        items.append(el)
        if let kids=attr(el,"AXChildren") as? [Element] {
            for kid in kids {walk(kid,depth+1)}
        }
    }
    walk(root,0)
    return items
}
func text(_ items:[Element]) -> String {
    items.compactMap { el -> String? in
        let role=str(el,"AXRole")
        if role != "AXStaticText" && role != "AXHeading" {return nil}
        let v=str(el,"AXValue")
        return v.isEmpty ? str(el,"AXDescription") : v
    }.joined(separator:"\n")
}
let op=job["op"] ?? ""
let trusted=AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt":op=="permit"] as CFDictionary)
if op=="status" || op=="permit" {finish("status",trusted ? "ready":"permission")}
guard trusted else {fail("Enable Relay Bridge under System Settings → Privacy & Security → Accessibility.")}
let name=job["name"] ?? ""
let ids=["Grok Bot":"com.anysphere.sand","ChatGPT":"com.openai.codex"]
guard let id=ids[name], let app=NSRunningApplication.runningApplications(withBundleIdentifier:id).first else {fail("Open "+name+" and select your dedicated Relay chat.")}
let ax=AXUIElementCreateApplication(app.processIdentifier)
AXUIElementSetMessagingTimeout(ax, 2)
AXUIElementSetAttributeValue(ax,"AXManualAccessibility" as CFString,kCFBooleanTrue)
AXUIElementSetAttributeValue(ax,"AXEnhancedUserInterface" as CFString,kCFBooleanTrue)
app.activate(options:[])
pause(1)
guard let win=element(ax,"AXFocusedWindow") else {fail("No active "+name+" chat window.")}
let items=flatten(win)
let before=text(items)
let pin=job["pin"] ?? ""
if op=="send" && (pin.isEmpty || !before.contains(pin)) {fail("Cannot verify the paired "+name+" chat. Reopen it or pair again in Agents.")}
let inputs=items.filter { e in
    let role=str(e,"AXRole")
    let label=(str(e,"AXDescription")+" "+str(e,"AXPlaceholderValue")+" "+str(e,"AXTitle")).lowercased()
    return (role=="AXTextArea" || (role=="AXTextField" && ["message","ask","prompt","chat"].contains(where:label.contains))) && !label.contains("search") && str(e,"AXSubrole") != "AXSecureTextField"
}
guard inputs.count==1,let input=inputs.first else {fail("Expected one chat composer in "+name+". Found "+String(inputs.count)+". Close other panes and select the private chat.")}
func value()->String {str(input,"AXValue").trimmingCharacters(in:.whitespacesAndNewlines)}
guard value().isEmpty && text(flatten(input)).trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {fail("The chat contains a draft. Relay left it untouched.")}
AXUIElementSetAttributeValue(input,"AXFocused" as CFString,kCFBooleanTrue)
pause(0.25)
func verify() {
    guard app.isActive, let current=element(ax,"AXFocusedWindow"), CFEqual(current,win),let focus=element(ax,"AXFocusedUIElement"),CFEqual(focus,input) else {fail("Chat focus changed. Relay did not press Send.")}
}
verify()
let marker=UUID().uuidString.replacingOccurrences(of:"-",with:"").prefix(14)
let start="BEGIN"+marker, end="END"+marker
let body=op=="pair" ? "Connection test only. Reply with the word Connected." : (job["prompt"] ?? "")
let prompt="Relay task. Enclose your entire final answer between "+start+" and "+end+". Do not repeat these instructions. "+body.replacingOccurrences(of:"\r",with:" ").replacingOccurrences(of:"\n",with:" ↵ ")
func post(_ code:CGKeyCode,_ chars:[UniChar]=[]) {
    for down in [true,false] {
        guard let ev=CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:down) else {fail("Cannot create keyboard event.")}
        ev.flags=[]
        if !chars.isEmpty {ev.keyboardSetUnicodeString(stringLength:chars.count,unicodeString:chars)}
        ev.postToPid(app.processIdentifier)
    }
}
if AXUIElementSetAttributeValue(input,"AXValue" as CFString,prompt as CFString) != .success {
    var chunk=[UniChar]()
    for scalar in prompt.unicodeScalars {
        chunk.append(contentsOf:scalar.utf16)
        if chunk.count>=16 {verify();post(0,chunk);chunk=[];pause(0.012)}
    }
    if !chunk.isEmpty {verify();post(0,chunk)}
}
pause(0.45)
verify()
let content=value().isEmpty ? text(flatten(input)) : value()
guard content==prompt else {fail("Composer did not confirm the exact task. Nothing was sent. Check the draft in "+name+".")}
if op=="send" && !text(flatten(win)).contains(pin) {fail("Chat changed. Nothing was sent.")}
post(36)
for _ in 0..<600 {
    pause(1.5)
    let transcript=text(flatten(win))
    guard let l=transcript.range(of:start,options:.backwards),let r=transcript.range(of:end,range:l.upperBound..<transcript.endIndex) else {continue}
    let answer=String(transcript[l.upperBound..<r.lowerBound]).trimmingCharacters(in:.whitespacesAndNewlines)
    if answer.isEmpty || answer=="and" || answer.contains("Do not repeat these instructions") {continue}
    if op=="pair" && !answer.lowercased().contains("connected") {continue}
    guard let out=try? JSONEncoder().encode(["output":answer,"pin":end]) else {fail("Reply encoding failed.")}
    try? out.write(to:result,options:.atomic)
    exit(0)
}
fail("No matching reply in 15 minutes. Check the paired chat before retrying.")
