#!/usr/bin/python3 -I
"""GTK 4 host for soongGDE's shared offline WebKit interface."""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import sys

import cairo
import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Gdk", "4.0")
gi.require_version("WebKit", "6.0")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from session import Session, export_data

APP_ID = "io.github.jspaul2003.soongGDE"
INDEX = (ROOT / "Web" / "index.html").as_uri()
VIEWS = ("map", "sequence", "features", "file", "records", "library", "analyze", "compare", "gel", "trace")


class Viewer(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.HANDLES_OPEN)
        self.state = Session(ROOT / "documents", Path(GLib.get_user_data_dir()) / "soongGDE")
        self.reader = ThreadPoolExecutor(max_workers=1)
        self.pending = deque()
        self.skipped = []
        self.window = None
        self.ready = False
        self.reading = False
        self.confirming = False

    def do_startup(self):
        Gtk.Application.do_startup(self)
        shortcuts = {
            "o": ("open",), "e": ("export",), "p": ("print",), "w": ("close",),
            "f": ("find",), "s": ("saveNote",), "comma": ("display",), "q": ("quit",),
            "Page_Up": ("moveTab", -1), "Page_Down": ("moveTab", 1),
        }
        for i, view in enumerate(VIEWS, 1):
            shortcuts[str(i % 10)] = ("tab", view)
        for key, command in shortcuts.items():
            action = Gio.SimpleAction.new("key-" + key.replace("_", "-"), None)
            action.connect("activate", lambda *_, args=command: self.shortcut(*args))
            self.add_action(action)
            accels = ["<Control>" + key]
            if key == "Page_Up":
                accels.extend(["<Control><Shift>Tab", "<Control>ISO_Left_Tab"])
            elif key == "Page_Down":
                accels.append("<Control>Tab")
            self.set_accels_for_action("app." + action.get_name(), accels)

    def shortcut(self, action, data=""):
        if self.window and action == "quit":
            self.window.close()
        elif self.ready and action == "open":
            self.choose_files()
        elif self.ready:
            self.send(action, data)

    def do_activate(self):
        if self.window:
            self.window.present()
            return
        self.window = Gtk.ApplicationWindow(application=self, title="soongGDE")
        self.window.set_default_size(1260, 820)
        self.window.set_size_request(360, 480)
        self.window.set_icon_name(APP_ID)
        self.window.connect("close-request", self.close_request)
        manager = WebKit.UserContentManager()
        manager.connect("script-message-received::native", self.message)
        manager.register_script_message_handler("native", None)
        self.web = WebKit.WebView(user_content_manager=manager,
                                  network_session=WebKit.NetworkSession.new_ephemeral())
        self.web.connect("decide-policy", self.allow_page)
        self.web.connect("web-process-terminated", self.terminated)
        self.web.get_settings().set_enable_page_cache(False)
        self.web.get_settings().set_enable_back_forward_navigation_gestures(False)
        self.web.get_settings().set_enable_html5_local_storage(False)
        self.web.get_settings().set_enable_media(False)
        target = Gtk.DropTarget.new(Gdk.FileList, Gdk.DragAction.COPY)
        target.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        target.connect("drop", self.drop_files)
        self.window.add_controller(target)
        self.window.set_child(self.web)
        self.web.load_uri(INDEX)
        self.window.present()

    def do_open(self, files, count, hint):
        self.do_activate()
        self.queue_files(files)

    def do_shutdown(self):
        self.ready = False
        self.pending.clear()
        self.reader.shutdown(wait=False, cancel_futures=True)
        Gtk.Application.do_shutdown(self)

    def allow_page(self, view, decision, kind):
        if kind == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            uri = decision.get_navigation_action().get_request().get_uri()
            if uri == INDEX and not self.ready:
                return False
        elif kind != WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
            return False
        decision.ignore()
        return True

    def terminated(self, view, reason):
        self.ready = False
        Gtk.AlertDialog(message="The document view stopped.",
                        detail="Reopen soongGDE to continue. Unsaved notes or annotation edits may have been lost.").show(self.window)

    def send(self, action, data=""):
        if not self.ready:
            return
        # Bind all file contents as a value. No imported text becomes script.
        args = GLib.Variant("a{sv}", {
            "action": GLib.Variant("s", action),
            "payload": GLib.Variant("s", json.dumps(data, ensure_ascii=False, separators=(",", ":"))),
        })
        self.web.call_async_javascript_function(
            "window.receive(action, JSON.parse(payload))", -1, args, None, None, None, self.delivered)

    def delivered(self, view, result):
        try:
            view.call_async_javascript_function_finish(result)
        except GLib.Error as error:
            if self.ready:
                print("Display error:", error.message, file=sys.stderr)

    def appearance(self, prefs):
        gtk = Gtk.Settings.get_default()
        if prefs["appearance"] == "system":
            gtk.reset_property("gtk-application-prefer-dark-theme")
        else:
            gtk.set_property("gtk-application-prefer-dark-theme", prefs["appearance"] == "dark")

    def started(self):
        self.ready = True
        try:
            prefs = self.state.load_settings()
            self.appearance(prefs)
            self.send("settings", prefs)
        except (ValueError, OSError) as error:
            self.send("error", str(error))
        try:
            self.send("collections", self.state.documents("list"))
        except (ValueError, OSError) as error:
            self.send("error", str(error))
        self.read_next()

    def message(self, manager, value):
        if self.web.get_uri() != INDEX:
            return
        try:
            body = json.loads(value.to_json(0))
            if not isinstance(body, dict):
                return
            cmd, key = body.get("cmd"), body.get("id", "")
            if not self.ready:
                if cmd == "ready":
                    self.started()
                return
            if cmd == "open":
                self.choose_files()
            elif cmd == "preferences":
                self.appearance(self.state.save_settings(body["settings"]))
            elif cmd == "dirty" and key in self.state.active:
                self.state.dirty.add(key)
            elif cmd == "close":
                self.state.close(key)
            elif cmd == "note":
                self.state.save_note(key, body["text"])
                self.send("saved", {"id": key, "request": body["request"]})
            elif cmd == "annotationsDirty":
                self.state.annotations_changed(key, body.get("dirty"))
            elif cmd == "annotationsSave":
                request = body.get("request")
                reply = {"id": key, "request": request}
                try:
                    if type(request) is not int or request < 0:
                        raise ValueError("Invalid annotation save request.")
                    self.state.save_annotations(key, body.get("text"))
                except (ValueError, OSError) as error:
                    reason = str(error) if isinstance(error, ValueError) else "Check storage and permissions."
                    self.send("annotationsError", {**reply, "message": "Could not save annotations. " + reason})
                else:
                    self.send("annotationsSaved", reply)
            elif cmd == "save":
                self.save_file(*export_data(body))
            elif cmd == "print" and body.get("ext") == "png":
                self.print_map(export_data(body)[1])
            elif cmd == "collectionSave":
                self.send("collections", self.state.documents("add", name=body["title"],
                                                              keys=body["ids"], paths=self.state.paths))
                self.send("success", "Saved collection on this device.")
            elif cmd == "collectionRemove":
                self.confirm("Remove this collection?", "Source documents and notes will remain on disk.",
                             "Remove", lambda: self.send("collections", self.state.documents("remove", id=key)))
            elif cmd == "collectionLoad":
                entries = self.state.documents("files", id=key)
                self.enqueue([(Path(e["path"]), e["hash"]) for e in entries])
        except (KeyError, TypeError, ValueError, OSError, GLib.Error, cairo.Error) as error:
            self.send("error", str(error))

    def queue_files(self, files):
        if len(files) > 30:
            self.enqueue_error("Open up to 30 files at once.")
            return
        paths = [f.get_path() for f in files]
        if any(path is None for path in paths):
            self.enqueue_error("Choose local files only.")
            return
        self.enqueue([(Path(path), None) for path in paths])

    def enqueue_error(self, message):
        if self.ready:
            self.send("error", message)
        else:
            Gtk.AlertDialog(message=message).show(self.window)

    def enqueue(self, entries):
        self.pending.extend(entries)
        if self.ready and not self.reading:
            self.read_next()

    def read_next(self):
        if not self.pending:
            if self.reading:
                self.send("loaded")
                if self.skipped:
                    count = len(self.skipped)
                    summary = " • ".join(self.skipped[:3])
                    self.send("error", f"{count} file(s) skipped. {summary}")
                    self.skipped.clear()
            self.reading = False
            return
        self.reading = True
        self.send("loading", len(self.pending))
        path, expected = self.pending.popleft()
        future = self.reader.submit(self.state.read, path, expected)
        future.add_done_callback(lambda f: GLib.idle_add(self.file_ready, path, f))

    def file_ready(self, path, future):
        try:
            data = future.result()
            self.state.opened(path, data)
            self.send("document", data)
        except (OSError, ValueError) as error:
            self.skipped.append(f"{path.name} — {error}")
        self.read_next()
        return GLib.SOURCE_REMOVE

    def drop_files(self, target, value, x, y):
        self.queue_files(value.get_files())
        return True

    def dialog_error(self, error):
        if not any(error.matches(Gtk.dialog_error_quark(), code)
                   for code in (Gtk.DialogError.DISMISSED, Gtk.DialogError.CANCELLED)):
            self.send("error", error.message)

    def choose_files(self):
        def chosen(dialog, result):
            try:
                self.queue_files(list(dialog.open_multiple_finish(result)))
            except GLib.Error as error:
                self.dialog_error(error)

        Gtk.FileDialog(title="Open documents").open_multiple(self.window, None, chosen)

    def save_file(self, name, data):
        def chosen(dialog, result):
            try:
                path = dialog.save_finish(result).get_path()
                if path is None:
                    raise ValueError("Choose a local export location.")
                self.state.export(Path(path), data)
                self.send("success", "Saved " + Path(path).name)
            except GLib.Error as error:
                self.dialog_error(error)
            except (ValueError, OSError) as error:
                self.send("error", str(error))

        Gtk.FileDialog(title="Export", initial_name=name).save(self.window, None, chosen)

    def print_map(self, data):
        image = cairo.ImageSurface.create_from_png(BytesIO(data))
        w, h = image.get_width(), image.get_height()

        def draw(operation, context, page):
            ratio = min(context.get_width() / w, context.get_height() / h)
            canvas = context.get_cairo_context()
            canvas.translate((context.get_width() - w * ratio) / 2, (context.get_height() - h * ratio) / 2)
            canvas.scale(ratio, ratio)
            canvas.set_source_surface(image)
            canvas.paint()

        job = Gtk.PrintOperation(n_pages=1, job_name="soongGDE map")
        page = Gtk.PageSetup()
        if w > h:
            page.set_orientation(Gtk.PageOrientation.LANDSCAPE)
        job.set_default_page_setup(page)
        job.connect("draw-page", draw)
        job.run(Gtk.PrintOperationAction.PRINT_DIALOG, self.window)

    def confirm(self, message, detail, button, accepted):
        if self.confirming:
            return
        self.confirming = True

        def chosen(dialog, result):
            self.confirming = False
            try:
                if dialog.choose_finish(result) == 1:
                    accepted()
            except (ValueError, OSError, GLib.Error) as error:
                self.send("error", str(error))

        prompt = Gtk.AlertDialog(message=message, detail=detail, buttons=["Cancel", button],
                                 cancel_button=0, default_button=0)
        prompt.choose(self.window, None, chosen)

    def close_request(self, window):
        if not self.state.dirty and not self.state.annotation_dirty:
            return False
        self.confirm("Discard unsaved changes?", "Cancel to keep editing your annotations or personal notes.",
                     "Discard and quit", window.destroy)
        return True


if __name__ == "__main__":
    GLib.set_application_name("soongGDE")
    raise SystemExit(Viewer().run(sys.argv))
