package dev.osmanjimenez.fuentra;

import android.Manifest;
import android.app.Instrumentation;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.KeyCharacterMap;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class BundledAppTest {
    private static final Instrumentation inst=InstrumentationRegistry.getInstrumentation();
    public String eval(ActivityScenario<MainActivity> scenario,String script)throws Exception{
        AtomicReference<String> value=new AtomicReference<>();
        CountDownLatch latch=new CountDownLatch(1);
        scenario.onActivity(a->a.getBridge().getWebView().evaluateJavascript(script,result->{value.set(result);latch.countDown();}));
        assertTrue("WebView callback timeout",latch.await(10,TimeUnit.SECONDS));return value.get();
    }
    public void waitFor(ActivityScenario<MainActivity> scenario,String script)throws Exception{
        long end=SystemClock.elapsedRealtime()+35000;String val=null;
        while(SystemClock.elapsedRealtime()<end){val=eval(scenario,script);if("true".equals(val))return;SystemClock.sleep(300);}
        captureDiagnostics(scenario);
        fail("Condition not met: "+script+" value="+val);
    }
    private void captureDiagnostics(ActivityScenario<MainActivity> scenario){
        try{Bitmap b=inst.getUiAutomation().takeScreenshot();if(b!=null){try(FileOutputStream o=new FileOutputStream(new File(inst.getTargetContext().getFilesDir(),"native-failure.png"))){b.compress(Bitmap.CompressFormat.PNG,100,o);}finally{b.recycle();}}
           AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
           System.out.println("Fuentra native window "+(root==null?"none":root.getPackageName())+" focus="+activityFocused(scenario));
           System.out.println("Fuentra UI "+eval(scenario,"document.body.innerText.slice(0,1600)"));
           System.out.println("Fuentra input probe "+eval(scenario,"JSON.stringify({probe:window.__fnProbe||null,viewport:[innerWidth,innerHeight,devicePixelRatio],active:document.activeElement?.tagName,textarea:document.querySelector('textarea[placeholder^=Tu]')?.value,trustedInputs:window.__fnTrustedInputs??null})"));
        }catch(Exception e){System.out.println("No diagnostic screenshot: "+e.getClass().getSimpleName());}
    }
    private boolean activityFocused(ActivityScenario<MainActivity> scenario){
        AtomicReference<Boolean> focused=new AtomicReference<>(false);
        scenario.onActivity(a->focused.set(a.hasWindowFocus()));
        return Boolean.TRUE.equals(focused.get());
    }
    private boolean exactText(AccessibilityNodeInfo root,String value){
        return root.findAccessibilityNodeInfosByText(value).stream().anyMatch(n->n.getText()!=null&&value.contentEquals(n.getText()));
    }
    private void clickNativeDialogAction(AccessibilityNodeInfo root,String label){
        var matches=root.findAccessibilityNodeInfosByText(label);
        AccessibilityNodeInfo button=matches.stream().filter(n->n.getText()!=null&&label.contentEquals(n.getText())).findFirst().orElse(null);
        assertNotNull("Expected exact system dialog action "+label,button);
        for(int i=0;i<4&&!button.isClickable()&&button.getParent()!=null;i++)button=button.getParent();
        assertTrue("Verified clickable Android system dialog button "+label,button.isClickable());
        assertTrue("Android system dialog action "+label,button.performAction(AccessibilityNodeInfo.ACTION_CLICK));
    }
    private int systemWaits=0;
    // Disposable emulator only: handle exactly two known OS-owned overlays.
    // Do not dismiss an ANR of Fuentra, never kill the system process.
    // Wait for actual native focus before measuring/injecting; DOM hit-testing alone
    // cannot see a native dialog covering the WebView.
    private void ensureForeground(ActivityScenario<MainActivity> scenario)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+25000;
        String last="no root";
        while(SystemClock.elapsedRealtime()<deadline){
            AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
            String pkg=root==null?"none":String.valueOf(root.getPackageName());
            boolean focus=activityFocused(scenario);last=pkg+" focus="+focus;
            if(root!=null&&"android".equals(pkg)){
                if(exactText(root,"Process system isn't responding")){
                    if(systemWaits>=3){captureDiagnostics(scenario);fail("AOSP system ANR persisted after bounded Wait actions");}
                    systemWaits++;System.out.println("AOSP OS-owned system ANR; exact Wait action "+systemWaits+"/3");
                    clickNativeDialogAction(root,"Wait");SystemClock.sleep(1200);continue;
                }
                if(exactText(root,"Quickstep isn't responding")){
                    if(systemWaits>=3){captureDiagnostics(scenario);fail("AOSP Quickstep ANR persisted");}
                    systemWaits++;clickNativeDialogAction(root,"Wait");SystemClock.sleep(1200);continue;
                }
                if(exactText(root,"Fuentra isn't responding")||exactText(root,"Process dev.osmanjimenez.fuentra isn't responding")){
                    captureDiagnostics(scenario);fail("App under test ANR; never dismiss");
                }
            }
            if("dev.osmanjimenez.fuentra".equals(pkg)&&focus)return;
            SystemClock.sleep(250);
        }
        captureDiagnostics(scenario);fail("Native foreground unavailable: "+last);
    }
    private void assertForegroundNow(ActivityScenario<MainActivity> scenario){
        AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
        if(root==null||!"dev.osmanjimenez.fuentra".equals(String.valueOf(root.getPackageName()))||!activityFocused(scenario)){
            captureDiagnostics(scenario);fail("A native overlay/focus change appeared after target geometry; no input injected");
        }
    }
    private void armProbe(ActivityScenario<MainActivity> scenario,String selector)throws Exception{
        String q=JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{window.__fnProbeCleanup?.();const p={click:0,pointerdown:0,pointerup:0,pointercancel:0};const f=e=>{if(e.isTrusted&&e.target instanceof Element&&e.target.closest("+q+"))p[e.type]++};for(const t of Object.keys(p))document.addEventListener(t,f,true);window.__fnProbe=p;window.__fnProbeCleanup=()=>{for(const t of Object.keys(p))document.removeEventListener(t,f,true)};return true})()"));
    }
    public void tap(ActivityScenario<MainActivity> scenario,String selector)throws Exception{
        ensureForeground(scenario);String q=JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{const e=document.querySelector("+q+");if(!e)return false;e.scrollIntoView({block:e.closest('main')?'center':'nearest',inline:'nearest',behavior:'instant'});return true})()"));
        SystemClock.sleep(550);ensureForeground(scenario);
        JSONArray rect=new JSONArray(eval(scenario,"(()=>{const e=document.querySelector("+q+"),r=e.getBoundingClientRect(),x=(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2,y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2;return [x,y,devicePixelRatio,e.contains(document.elementFromPoint(x,y)),!e.disabled,r.width,r.height]})()"));
        if(!rect.getBoolean(3)||!rect.getBoolean(4))captureDiagnostics(scenario);
        assertTrue("Touch target visible and enabled: "+selector+" "+rect,rect.getBoolean(3)&&rect.getBoolean(4));
        if(selector.startsWith("[data-test="))assertTrue("Core touch target >=48px: "+selector+" "+rect,rect.getDouble(5)>=47.5&&rect.getDouble(6)>=47.5);
        int[] origin=new int[2];scenario.onActivity(a->a.getBridge().getWebView().getLocationOnScreen(origin));
        armProbe(scenario,selector);assertForegroundNow(scenario);
        float x=(float)(origin[0]+rect.getDouble(0)*rect.getDouble(2)),y=(float)(origin[1]+rect.getDouble(1)*rect.getDouble(2));long t=SystemClock.uptimeMillis();
        System.out.println("Fuentra physical tap "+selector+" "+rect+" screen="+x+","+y);
        MotionEvent d=MotionEvent.obtain(t,t,MotionEvent.ACTION_DOWN,x,y,0),u=MotionEvent.obtain(t,t+65,MotionEvent.ACTION_UP,x,y,0);
        d.setSource(InputDevice.SOURCE_TOUCHSCREEN);u.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{assertTrue(inst.getUiAutomation().injectInputEvent(d,true));SystemClock.sleep(65);assertTrue(inst.getUiAutomation().injectInputEvent(u,true));}finally{d.recycle();u.recycle();}
        waitFor(scenario,"window.__fnProbe?.click===1 && window.__fnProbe?.pointerdown===1 && window.__fnProbe?.pointerup===1 && window.__fnProbe?.pointercancel===0");
    }

    public void back(ActivityScenario<MainActivity> s)throws Exception{
        ensureForeground(s);inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
    }
    public void nav(ActivityScenario<MainActivity> s,String id)throws Exception {
        tap(s,".mobile-nav [data-nav='"+id+"']");
    }
    public void openArticle(ActivityScenario<MainActivity> s,String id)throws Exception {
        waitFor(s,"!!document.querySelector('[data-article-id="+id+"] .art-open')");
        tap(s,"[data-article-id="+id+"] .art-open");
        waitFor(s,"!!document.querySelector('fn-reader .art-title[data-article-id="+id+"]')");
    }
    private boolean isImeVisible(ActivityScenario<MainActivity> s){
        AtomicReference<Boolean> visible=new AtomicReference<>(false);
        s.onActivity(a->{var insets=a.getWindow().getDecorView().getRootWindowInsets();
            visible.set(insets!=null&&android.os.Build.VERSION.SDK_INT>=30&&insets.isVisible(android.view.WindowInsets.Type.ime()));});
        return Boolean.TRUE.equals(visible.get());
    }
    private void waitForKeyboardReady(ActivityScenario<MainActivity> s)throws Exception{
        long end=SystemClock.elapsedRealtime()+25000;
        String before=null;int stable=0;
        while(SystemClock.elapsedRealtime()<end){
            ensureForeground(s);
            boolean shown=isImeVisible(s);
            String viewport=eval(s,"[innerWidth,innerHeight,visualViewport?.width,visualViewport?.height,visualViewport?.offsetTop,document.activeElement===document.querySelector('textarea[placeholder^=Tu]')]");
            boolean foreground=activityFocused(s);
            AccessibilityNodeInfo root=inst.getUiAutomation().getRootInActiveWindow();
            boolean appWindow=root!=null&&"dev.osmanjimenez.fuentra".equals(String.valueOf(root.getPackageName()));
            boolean eligible=shown&&foreground&&appWindow&&new JSONArray(viewport).getBoolean(5);
            stable=eligible?(viewport.equals(before)?stable+1:1):0;
            before=eligible?viewport:null;
            if(stable>=4){System.out.println("Fuentra keyboard ready: stable native foreground and IME "+viewport);return;}
            SystemClock.sleep(350);
        }
        captureDiagnostics(s);fail("Android IME/foreground/viewport never stabilized");
    }
    public void saveNote(ActivityScenario<MainActivity> s,String note)throws Exception {
        tap(s,"[aria-label='Guardar cita o nota']");
        waitFor(s,"!!document.querySelector('textarea[placeholder^=Tu]')");
        tap(s,"textarea[placeholder^=Tu]");
        // A visible IME alone does not establish that Android has finished routing
        // keyboard events to the focused WebView. In the OTA fixture AOSP run,
        // the launcher ANR overlay outlived IME onShown. The initial key events
        // were lost while the last two reached the textarea. Require actual
        // native foreground and stable IME/viewport before dispatching anything.
        waitFor(s,"document.activeElement===document.querySelector('textarea[placeholder^=Tu]')");
        waitForKeyboardReady(s);
        assertEquals("true",eval(s,"(()=>{const el=document.querySelector('textarea[placeholder^=Tu]');if(el.value!==''||document.activeElement!==el)return false;window.__fnTrustedInputs=0;el.addEventListener('input',e=>{if(e.isTrusted)window.__fnTrustedInputs++});return true})()"));
        KeyCharacterMap keyboard=KeyCharacterMap.load(KeyCharacterMap.VIRTUAL_KEYBOARD);
        for(int i=0;i<note.length();i++){
            ensureForeground(s);
            waitFor(s,"document.activeElement===document.querySelector('textarea[placeholder^=Tu]')");
            assertForegroundNow(s);
            assertTrue("IME visible before key "+i,isImeVisible(s));
            KeyEvent[] events=keyboard.getEvents(new char[]{note.charAt(i)});
            assertNotNull("Native ASCII key events",events);
            for(KeyEvent event:events){
                KeyEvent key=KeyEvent.changeTimeRepeat(event,SystemClock.uptimeMillis(),0);
                key.setSource(InputDevice.SOURCE_KEYBOARD);
                assertTrue("Inject native key event",inst.getUiAutomation().injectInputEvent(key,true));
                SystemClock.sleep(45);
            }
            // No blind batch, retry or JS value assignment: every key must
            // produce a trusted DOM input and the precise prefix before typing on.
            waitFor(s,"document.querySelector('textarea[placeholder^=Tu]')?.value==="+JSONObject.quote(note.substring(0,i+1))+"&&window.__fnTrustedInputs>="+(i+1));
        }
        waitFor(s,"document.querySelector('textarea[placeholder^=Tu]')?.value==="+JSONObject.quote(note)+"&&window.__fnTrustedInputs>="+note.length());
        // The first Android back may be consumed by the IME. Do not close the reader.
        AtomicReference<Boolean> ime=new AtomicReference<>(false);
        s.onActivity(a->{var insets=a.getWindow().getDecorView().getRootWindowInsets();ime.set(insets!=null&&android.os.Build.VERSION.SDK_INT>=30&&insets.isVisible(android.view.WindowInsets.Type.ime()));});
        if(ime.get()){inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);SystemClock.sleep(500);}
        if("true".equals(eval(s,"!!document.querySelector('[data-note-save]')")))tap(s,"[data-note-save]");
        else fail("Reader note edit did not survive closing IME");
        waitFor(s,"!document.querySelector('textarea[placeholder^=Tu]')");
    }
    @Test public void actualReadingNotesThemePersistsAndBack()throws Exception{
        var context=inst.getTargetContext();
        assertEquals("dev.osmanjimenez.fuentra",context.getPackageName());
        assertEquals(PackageManager.PERMISSION_GRANTED,context.checkSelfPermission(Manifest.permission.INTERNET));
        assertEquals(PackageManager.PERMISSION_DENIED,context.checkSelfPermission("android.permission.READ_EXTERNAL_STORAGE"));
        assertEquals(PackageManager.PERMISSION_DENIED,context.checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE"));
        try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
            waitFor(s,"location.origin==='https://localhost' && !!document.querySelector('[data-article-id=art-local-first] .art-open')");
            nav(s,"sources");waitFor(s,"!!document.querySelector('fn-sources .head-btns button:last-child')");
            tap(s,"fn-sources .head-btns button:last-child");
            waitFor(s,"!!document.querySelector('[data-test=add-source-modal]')&&!!document.querySelector('main.workspace[inert]')");
            back(s);waitFor(s,"!document.querySelector('[data-test=add-source-modal]')&&!document.querySelector('main.workspace[inert]')");
            nav(s,"feed");openArticle(s,"art-local-first");
            tap(s,"[aria-label='Guardar en favoritos']");
            waitFor(s,"document.querySelector('fn-reader button[title=Favorito]')?.classList.contains('active')");
            saveNote(s,"Nota QA");
            back(s);waitFor(s,"!document.querySelector('fn-reader .reader-shell') && !!document.querySelector('fn-feed-list')");
            nav(s,"notes");waitFor(s,"document.querySelector('fn-notes')?.innerText.includes('Nota QA')");
            nav(s,"settings");waitFor(s,"!!document.querySelector('[data-theme-choice=dark]')");
            tap(s,"[data-theme-choice=dark]");
            waitFor(s,"document.documentElement.dataset.theme==='dark'");
            s.recreate();
            waitFor(s,"location.origin==='https://localhost' && document.documentElement.dataset.theme==='dark'&&!!document.querySelector('[data-view=saved]')");
            tap(s,"[data-view=saved]");
            waitFor(s,"!!document.querySelector('[data-article-id=art-local-first] .art-open')");
            nav(s,"notes");waitFor(s,"document.querySelector('fn-notes')?.innerText.includes('Nota QA')");
            back(s);waitFor(s,"!!document.querySelector('fn-feed-list')");
        }
    }
}
