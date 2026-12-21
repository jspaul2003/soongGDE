import Cocoa
import WebKit
import UniformTypeIdentifiers

final class FileView: WKWebView {
    var receiveFiles: (([URL])->Void)?
    private func urls(_ info: NSDraggingInfo) -> [URL] {
        info.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly:true]) as? [URL] ?? []
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        urls(sender).isEmpty ? [] : .copy
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation { draggingEntered(sender) }
    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool { !urls(sender).isEmpty }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let files = urls(sender)
        if files.isEmpty { return false }
        receiveFiles?(files)
        return true
    }
}

@main final class SoongGDEApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private var window: NSWindow!
    private var view: FileView!
    private var ready = false
    private var pending = [URL]()
    private var active = [String: Int]()
    private var paths=[String:URL]()
    private var dirty=Set<String>()
    private var allowExit=false
    private var shelf: Shelf { Shelf(directory:notes.deletingLastPathComponent()) }
    private var sourceURLs = Set<URL>()
    private let queue = DispatchQueue(label: "local.soonggde.open", qos: .userInitiated)
    private let testing = CommandLine.arguments.contains("--test-ui")
    private let web = Bundle.main.resourceURL!.appendingPathComponent("Web")
    private let testArea = FileManager.default.temporaryDirectory.appendingPathComponent("soongGDECheck-"+UUID().uuidString,isDirectory:true)
    // Keep the original bundle identifier and preferences keys across the display-name change.
    private var notes: URL {
        if testing {return testArea.appendingPathComponent("Notes",isDirectory:true)}
        return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("soongGDE/Notes", isDirectory: true)
    }

    static func main() {
        let delegate = SoongGDEApp()
        let app = NSApplication.shared
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenus()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "native")
        view = FileView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.registerForDraggedTypes([.fileURL])
        view.receiveFiles = { [weak self] in self?.open($0) }
        let available = NSScreen.main?.visibleFrame.size ?? CGSize(width: 1280, height: 800)
        let frame = NSRect(x: 0, y: 0, width: min(1320, available.width-56), height: min(846, available.height-80))
        window = NSWindow(contentRect: frame, styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        window.title = "soongGDE 1.2"
        window.delegate=self
        window.minSize = NSSize(width: 900, height: 570)
        window.isReleasedWhenClosed = false
        window.contentView = view
        window.center()
        if !testing {
            applyAppearance(UserDefaults.standard.dictionary(forKey: "ArcfolioDisplay")?["appearance"] as? String)
        }
        if !testing { _ = window.setFrameAutosaveName("ArcfolioMain") }
        window.makeKeyAndOrderFront(nil)
        if !testing { NSApp.activate(ignoringOtherApps: true) }
        view.loadFileURL(web.appendingPathComponent("index.html"), allowingReadAccessTo: web)
        if testing {
            DispatchQueue.main.asyncAfter(deadline: .now()+25) { self.testFailure("Timeout") }
        }
    }
    private func applyAppearance(_ value: String?) {
        switch value {
        case "dark": NSApp.appearance = NSAppearance(named: .darkAqua)
        case "light": NSApp.appearance = NSAppearance(named: .aqua)
        default: NSApp.appearance = nil
        }
    }
    private func canExit() -> Bool {
        if dirty.isEmpty || allowExit {return true}
        let panel=NSAlert()
        panel.messageText="Discard unsaved personal notes?"
        panel.informativeText="Choose Keep Editing to return to the documents and save your notes in File."
        panel.addButton(withTitle:"Keep Editing")
        panel.addButton(withTitle:"Discard and Quit")
        allowExit = panel.runModal() == .alertSecondButtonReturn
        return allowExit
    }
    func windowShouldClose(_ sender:NSWindow) -> Bool {canExit()}
    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {canExit() ? .terminateNow : .terminateCancel}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        open(filenames.map { URL(fileURLWithPath: $0) })
        sender.reply(toOpenOrPrint: .success)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let ok = action.request.url?.standardizedFileURL == web.appendingPathComponent("index.html").standardizedFileURL
        decisionHandler(ok ? .allow : .cancel)
    }
    private func buildMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let sub = NSMenu(title: title)
            item.submenu = sub
            bar.addItem(item)
            return sub
        }
        func add(_ menu: NSMenu, _ title: String, _ selector: Selector, _ key: String, _ target: AnyObject? = nil) {
            let item = menu.addItem(withTitle: title, action: selector, keyEquivalent: key)
            item.target = target
        }
        let app = menu("soongGDE")
        add(app,"About soongGDE",#selector(NSApplication.orderFrontStandardAboutPanel(_:)),"",NSApp)
        app.addItem(.separator())
        add(app,"Display Settings…",#selector(displaySettings),",",self)
        app.addItem(.separator())
        add(app,"Hide soongGDE",#selector(NSApplication.hide(_:)),"h",NSApp)
        add(app,"Quit soongGDE",#selector(NSApplication.terminate(_:)),"q",NSApp)
        let file = menu("File")
        add(file,"Open…",#selector(pick),"o",self)
        add(file,"Show Example",#selector(example),"",self)
        file.addItem(.separator())
        add(file,"Save Personal Note",#selector(savePersonalNote),"s",self)
        add(file,"Export…",#selector(exportMenu),"e",self)
        add(file,"Print Map…",#selector(printMap),"p",self)
        add(file,"Close Document",#selector(closeDoc),"w",self)
        let edit = menu("Edit")
        for (name,sel,key) in [("Undo","undo:","z"),("Redo","redo:","Z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")] {
            add(edit,name,NSSelectorFromString(sel),key)
        }
        add(edit,"Find Annotation",#selector(find),"f",self)
        let views = menu("View")
        let names = ["Map","Sequence","Features","File","Records","Library","Analyze","Compare","Gel","Trace"]
        for (i,name) in names.enumerated() {
            add(views,name,#selector(changeView(_:)),String((i+1)%10),self)
        }
        add(views,"Enzymes",#selector(changeView(_:)),"",self)
        add(views,"Primers",#selector(changeView(_:)),"",self)
        add(views,"Lab",#selector(changeView(_:)),"",self)
        views.addItem(.separator())
        add(views,"Previous Document",#selector(previousDocument),"{",self)
        add(views,"Next Document",#selector(nextDocument),"}",self)
        let wm = menu("Window")
        add(wm,"Minimize",#selector(NSWindow.performMiniaturize(_:)),"m")
        add(wm,"Zoom",#selector(NSWindow.performZoom(_:)),"")
        NSApp.windowsMenu = wm
        NSApp.mainMenu = bar
    }
    @objc private func changeView(_ sender: NSMenuItem) { send("tab", sender.title.lowercased()) }
    @objc private func find() { send("find") }
    @objc private func closeDoc() { send("close") }
    @objc private func exportMenu() { send("export") }
    @objc private func previousDocument(){send("moveTab",-1)}
    @objc private func nextDocument(){send("moveTab",1)}
    @objc private func savePersonalNote(){send("saveNote")}
    @objc private func displaySettings(){send("display")}
    @objc private func printMap(){send("print")}
    @objc private func example() { send("example") }
    @objc private func pick() {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = true
        p.canChooseDirectories = false
        p.message = "Open documents, saved records or trace directories."
        p.allowedContentTypes = ["dna","rna","prot","dnaln","praln","gel","fasta","fa","faa","fna","fas","scf","ztr","ab1","abi","gb", "gbk", "gbff", "gbwithparts", "genbank", "gp", "gpff", "genpep", "genpept", "embl", "emb", "fq", "fastq", "aln", "clustal", "stockholm", "sto", "stk", "ffn", "frn", "fsa", "mpfa", "txt"].compactMap { UTType(filenameExtension:$0) }
        p.beginSheetModal(for: window) { result in if result == .OK { self.open(p.urls) } }
    }
    private func send(_ action: String, _ data: Any = "") {
        guard ready else { return }
        view.callAsyncJavaScript("return window.receive(action, data)", arguments:["action":action,"data":data], in:nil, in:.page) { result in
            if case .failure(let error) = result {
                if self.testing { self.testFailure(error.localizedDescription) }
                NSLog("soongGDE display error: %@", error.localizedDescription)
            }
        }
    }
    private func open(_ urls: [URL], saved:[Shelf.Item]?=nil) {
        guard ready else { pending += urls; return }
        if urls.count > (saved == nil ? 30 : 50) { send("error","Open up to 30 files at once."); return }
        send("loading",urls.count)
        queue.async {
            var problems=[String]()
            for (index,url) in urls.enumerated() {
                do {
                    var doc: Record
                    if let saved=saved { doc=try Shelf.checked(saved[index]) }
                    else { doc=try Reader.open(url) }
                    do {
                        doc.note = try PersonalNotes.load(self.notes.appendingPathComponent(doc.id+".txt")) ?? ""
                    } catch {
                        doc.warnings.append(PersonalNotes.warning)
                        for index in doc.members.indices {
                            doc.members[index].warnings.append(PersonalNotes.warning)
                        }
                    }
                    let id=doc.id
                    let letters=doc.members.isEmpty ? doc.sequence.utf8.count : doc.members.reduce(0) { $0+$1.sequence.utf8.count }
                    let length=letters + doc.rows.reduce(0) { $0 + $1.letters.utf8.count } + (doc.trace?.samples.count ?? 0)
                    let data = try JSONSerialization.jsonObject(with: JSONEncoder().encode(doc.displayRecord))
                    DispatchQueue.main.sync {
                        if self.active[id] == nil && (self.active.count >= 50 || self.active.values.reduce(0,+) + length > 24000000) {
                            self.send("error","Close some documents before opening more files.")
                        } else {
                            self.sourceURLs.insert(url.resolvingSymlinksInPath().standardizedFileURL)
                            if self.paths[id] == nil {self.paths[id]=url}
                            self.active[id] = length
                            self.send("document",data)
                        }
                    }
                } catch {
                    problems.append(url.lastPathComponent+" — "+error.localizedDescription)
                }
            }
            let message=problems.isEmpty ? "" : "\(problems.count) file(s) skipped. "+problems.prefix(3).joined(separator:" • ")
            DispatchQueue.main.async {
                self.send("loaded")
                if !message.isEmpty {self.send("error",message)}
            }
        }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String:Any], let cmd = body["cmd"] as? String else { return }
        let id = body["id"] as? String ?? ""
        switch cmd {
        case "ready":
            guard !ready else { return }
            ready = true
            if testing { runUITest(); return }
            if let settings=UserDefaults.standard.dictionary(forKey:"ArcfolioDisplay") {send("settings",settings)}
            do {send("collections",try shelf.summary())} catch {send("error",error.localizedDescription)}
            if !pending.isEmpty { open(pending); pending = [] }
        case "preferences":
            guard !testing,let settings=body["settings"] as? [String:Any],let size=settings["letters"] as? Int,let group=settings["group"] as? Int,
                  let color=settings["palette"] as? String,let hidden=settings["showHidden"] as? Bool,
                  [12,14,16,18].contains(size),[5,10,20].contains(group),["arc","source"].contains(color) else {return}
            let appearance = settings["appearance"] as? String ?? "system"
            guard ["system","light","dark"].contains(appearance) else {return}
            applyAppearance(appearance)
            UserDefaults.standard.set(["appearance":appearance,"letters":size,"group":group,"showHidden":hidden,"palette":color],forKey:"ArcfolioDisplay")
        case "print":
            guard !testing, let value=body["content"] as? String, let bytes=Data(base64Encoded:value),
                  let image=NSImage(data:bytes),image.size.width>0,image.size.height>0 else {return}
            let cfg=NSPrintInfo.shared.copy() as! NSPrintInfo
            cfg.orientation=image.size.width>image.size.height ? .landscape:.portrait
            cfg.horizontalPagination = .fit
            cfg.verticalPagination = .fit
            cfg.isHorizontallyCentered=true
            cfg.isVerticallyCentered=true
            let frame=NSRect(origin:.zero,size:image.size)
            let canvas=NSImageView(frame:frame)
            canvas.image=image
            canvas.imageScaling = .scaleProportionallyUpOrDown
            let op=NSPrintOperation(view:canvas,printInfo:cfg)
            op.showsPrintPanel=true
            op.run()
        case "open": pick()
        case "close": active[id] = nil; paths[id]=nil; dirty.remove(id)
        case "dirty": if active[id] != nil { dirty.insert(id) }
        case "collectionSave","collectionLoad","collectionRemove":
            do {
                if cmd=="collectionSave",let title=body["title"] as? String,let ids=body["ids"] as? [String] {
                    try shelf.add(title,ids,paths:paths)
                    send("success","Saved collection on this Mac.")
                } else if cmd=="collectionLoad" {
                    let items=try shelf.files(id)
                    open(items.map{URL(fileURLWithPath:$0.path)},saved:items)
                    return
                } else if cmd=="collectionRemove" {
                    let alert=NSAlert()
                    alert.messageText="Remove this collection from the library?"
                    alert.informativeText="Your documents and personal notes will remain on disk."
                    alert.addButton(withTitle:"Cancel")
                    alert.addButton(withTitle:"Remove Collection")
                    guard alert.runModal() == .alertSecondButtonReturn else {return}
                    try shelf.remove(id)
                }
                send("collections",try shelf.summary())
            } catch {send("error",error.localizedDescription)}
        case "note":
            guard active[id] != nil, let request = body["request"] as? Int,
                  let text = body["text"] as? String, text.utf8.count <= 400000 else { return }
            do {
                try FileManager.default.createDirectory(at:notes,withIntermediateDirectories:true)
                try text.write(to:notes.appendingPathComponent(id+".txt"),atomically:true,encoding:.utf8)
                dirty.remove(id)
                send("saved",["id":id, "request":request] as [String:Any])
            } catch { send("error","Could not save note. "+error.localizedDescription) }
        case "save":
            guard !testing else {return}
            guard let ext = body["ext"] as? String, ["svg","tsv","txt","json","png","ris"].contains(ext),
                  let content = body["content"] as? String, let name = body["name"] as? String else { return }
            let payload:Data
            if ext=="png" {
                guard let bytes=Data(base64Encoded:content),bytes.starts(with:[137,80,78,71,13,10,26,10]),NSImage(data:bytes) != nil else {
                    send("error","The map could not be rendered.");return
                }
                payload=bytes
            } else {payload=Data(content.utf8)}
            let p = NSSavePanel()
            if let type = UTType(filenameExtension: ext) { p.allowedContentTypes = [type] }
            p.nameFieldStringValue = String(name.prefix(135)).replacingOccurrences(of:"/",with:"-")+"."+ext
            p.beginSheetModal(for:window) { result in
                guard result == .OK, let url = p.url else { return }
                guard !self.sourceURLs.contains(url.resolvingSymlinksInPath().standardizedFileURL) else {
                    self.send("error","Choose a new name to preserve the source file."); return
                }
                do {
                    try payload.write(to:url,options:.atomic)
                    self.send("success","Saved "+url.lastPathComponent)
                } catch { self.send("error",error.localizedDescription) }
            }
        default: break
        }
    }
    private func testFailure(_ message: String) -> Never {
        FileHandle.standardError.write(Data(("UI check failed: "+message+"\n").utf8))
        exit(1)
    }
    private func runUITest() {
        guard let index = CommandLine.arguments.firstIndex(of:"--test-ui"),
              CommandLine.arguments.count > index+1 else { testFailure("Missing test directory") }
        let dir = URL(fileURLWithPath:CommandLine.arguments[index+1])
        do {
            let js = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("ui.js"),encoding:.utf8)
            let files = try CommandLine.arguments.dropFirst(index+2).map {
                try JSONSerialization.jsonObject(with:JSONEncoder().encode(Reader.open(URL(fileURLWithPath:$0))))
            }
            if CommandLine.arguments.count > index+2 {
                open([URL(fileURLWithPath:CommandLine.arguments[index+2])])
            }
            view.callAsyncJavaScript(js,arguments:["files":files],in:nil,in:.page) { result in
                switch result {
                case .failure(let e): self.testFailure(String(describing:e))
                case .success(let value):
                    print(value)
                    self.view.takeSnapshot(with:nil) { image,error in
                        guard let data = image?.tiffRepresentation,
                              let bitmap = NSBitmapImageRep(data:data), let png = bitmap.representation(using:.png,properties:[:]) else {
                            self.testFailure(error?.localizedDescription ?? "No snapshot")
                        }
                        do { try png.write(to:dir.appendingPathComponent("preview.png")) }
                        catch { self.testFailure(error.localizedDescription) }
                        if self.testing {try? FileManager.default.removeItem(at:self.testArea)}
                        exit(0)
                    }
                }
            }
        } catch { testFailure(error.localizedDescription) }
    }
}
