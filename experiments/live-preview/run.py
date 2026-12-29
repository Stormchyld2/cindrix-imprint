# Drives ?bench in WebKitGTK (Linux only). usage: xvfb-run -a /usr/bin/python3.12 run.py URL [timeout_s]
import gi,sys
gi.require_version('Gtk','3.0');gi.require_version('WebKit2','4.1')
from gi.repository import Gtk,WebKit2,GLib
url=sys.argv[1];limit=int(sys.argv[2]) if len(sys.argv)>2 else 600
w=Gtk.OffscreenWindow();w.set_default_size(1400,900)
v=WebKit2.WebView();w.add(v);w.show_all();v.load_uri(url)
def chk():
    t=v.get_title()
    if t and t.startswith('DONE'):
        def got(wv,res):
            print(wv.evaluate_javascript_finish(res).to_string(),flush=True);Gtk.main_quit()
        v.evaluate_javascript('window.__result',-1,None,None,None,got);return False
    return True
GLib.timeout_add(500,chk);GLib.timeout_add(limit*1000,lambda:(print('TIMEOUT',v.get_title()),Gtk.main_quit()))
Gtk.main()
