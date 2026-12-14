"""Exercise the built GTK app and real Swift / WebKit bridge using local fixtures."""
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
import json
import os
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
APP = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build/soongGDE-linux"
if APP.is_dir():
    APP = APP / "soonggde"
APP = APP.resolve()
tmp = tempfile.TemporaryDirectory()
area = Path(tmp.name)
os.environ["XDG_DATA_HOME"] = str(area)
loader = SourceFileLoader("host", str(APP))
host = module_from_spec(spec_from_loader("host", loader))
loader.exec_module(host)
GLib = host.GLib


class TestViewer(host.Viewer):
    result = "Test did not finish"

    def __init__(self):
        super().__init__()
        self.set_flags(self.get_flags() | host.Gio.ApplicationFlags.NON_UNIQUE)
        self.state = host.Session(APP.parent / "documents", area)
        self.paths = []
        for name, body in [("Offline test <&>.fa", ">First\nNNnN\n>Second\nNNN\n"),
                           ("Example.aln", "CLUSTAL W\n\nOne N-NN\nTwo NNN-\n")]:
            path = area / name
            path.write_text(body)
            self.paths.append(path)
        self.files = [self.state.read(p) for p in self.paths]

    def started(self):
        super().started()
        GLib.timeout_add_seconds(22, self.fail, "WebKit timeout")
        GLib.idle_add(self.test)

    def fail(self, message):
        self.result = message
        self.quit()
        return GLib.SOURCE_REMOVE

    def delivered(self, view, result):
        try:
            view.call_async_javascript_function_finish(result)
        except GLib.Error as error:
            self.fail(str(error))

    def test(self):
        checks = (ROOT / "Tests/ui.js").read_text()
        script = """
        const files=JSON.parse(docsJSON);
        await (async()=>{""" + checks + """})();
        $('optionsButton').click();
        $('appearance').value='dark';
        $('savePrefs').click();
        if(document.documentElement.dataset.theme!=='dark')throw Error('theme');
        showTab('analyze');
        document.querySelector('[data-analysis="translation"]').click();
        if($('translationGrid').childElementCount!==120)throw Error('translation');
        openDoc(files[0]);
        showTab('compare');
        $('compareRun').click();
        if(document.querySelectorAll('.alignedRow').length!==3 ||
           document.querySelector('.consensus code').textContent!=='NNN·')throw Error('comparison');
        openDoc(sample);
        showTab('gel');
        if(!$('gelPlot'))throw Error('gel');
        showTab('lab');
        if(!$('labRun'))throw Error('lab');
        showTab('trace');
        if(!$('tracePlot'))throw Error('trace');
        showTab('records');
        if(!$('historyPanel'))throw Error('history');
        if(uiErrors.length) throw Error(uiErrors.join(' / '));
        return true;
        """
        args = GLib.Variant("a{sv}", {"docsJSON": GLib.Variant("s", json.dumps(self.files))})
        self.web.call_async_javascript_function(script, -1, args, None, None, None, self.finish)
        return GLib.SOURCE_REMOVE

    def finish(self, view, result):
        try:
            assert view.call_async_javascript_function_finish(result).to_boolean()
            assert self.state.load_settings()["appearance"] == "dark"
            assert self.state.read(self.paths[0])["note"] == "Temporary note"
            assert self.state.documents("list")[0]["count"] == 1
            assert not self.state.dirty
            self.result = None
            self.quit()
        except Exception as error:
            self.fail(repr(error))


test = TestViewer()
test.run([str(APP), str(test.paths[0])])
if test.result is not None:
    raise SystemExit(test.result)
print("GTK and WebKit bridge checks passed")
