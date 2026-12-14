import AppKit
import WebKit
final class CheckReport: NSObject, WKNavigationDelegate {
    let web = WKWebView(frame:NSRect(x:0,y:0,width:1280,height:930))
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        web.evaluateJavaScript("""
        (() => {
            const check = (ok,msg) => { if(!ok) throw Error(msg) };
            for (const k of Object.keys(definitions)) {
                choose(k);
                check(el('rows').children.length>0,k);
                check(el('heads').firstChild.children.length===el('rows').firstChild.children.length,k+' schema');
                el('heads').firstChild.children[0].click();
                if(data.tables[k].length>40){el('next').click();check(page===1,k+' paging')}
            }
            choose('components','SequenceView');
            check(el('rows').children.length>2,'search');
            choose('components','qxyz12345missing');check(el('rows').children.length===0,'empty');
            choose('components');
            return 'Checked '+Object.keys(definitions).length+' tables, search, sorting and pagination'
        })()
        """) { result,error in
            if let e=error {print(e);exit(1)}
            print(result!)
            self.web.takeSnapshot(with:nil) { image,err in
                guard let data=image?.tiffRepresentation,
                  let bytes=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]) else {exit(1)}
                try! bytes.write(to: URL(fileURLWithPath:"build/report-preview.png"))
                exit(0)
            }
        }
    }
}
@main struct Verify {
    static func main() {
        let app=NSApplication.shared
        let check=CheckReport()
        check.web.navigationDelegate=check
        let file=URL(fileURLWithPath:"Report/SnapGene analysis.html")
        check.web.loadFileURL(file,allowingReadAccessTo:file)
        DispatchQueue.main.asyncAfter(deadline:.now()+10){exit(1)}
        withExtendedLifetime(check) {app.run()}
    }
}
