package dev.osmanjimenez.fuentra.ota;
import android.Manifest;
import android.app.Instrumentation;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import dev.osmanjimenez.fuentra.BuildConfig;
import dev.osmanjimenez.fuentra.MainActivity;
import dev.osmanjimenez.fuentra.BundledAppTest;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class FuentraOtaIntegrationTest {
 private static final Instrumentation inst=InstrumentationRegistry.getInstrumentation();
 private final BundledAppTest driver=new BundledAppTest();
 private void waitFor(ActivityScenario<MainActivity> s,String js)throws Exception{driver.waitFor(s,js);}
 private String eval(ActivityScenario<MainActivity> s,String js)throws Exception{return driver.eval(s,js);}
 private void tap(ActivityScenario<MainActivity> s,String sel)throws Exception{driver.tap(s,sel);}
 private void goSettings(ActivityScenario<MainActivity> s)throws Exception{
  driver.nav(s,"settings");waitFor(s,"!!document.querySelector('[data-ota-check],[data-ota-activate]')");
 }
 private void goLibrary(ActivityScenario<MainActivity> s)throws Exception{
  driver.nav(s,"feed");waitFor(s,"!!document.querySelector('fn-feed-list')&&location.origin==='https://localhost'");
 }
     private void connectFixture(ActivityScenario<MainActivity> s,FixtureServer server){
        s.onActivity(a->{
            PhotoLayraOtaPlugin p=(PhotoLayraOtaPlugin)a.getBridge().getPlugin("PhotoLayraOta").getInstance();
            assertNotNull(p);p.setFixtureConnector(server::open);
        });
    }
    private static byte[] readAll(InputStream in)throws IOException {
        try(InputStream source=in;ByteArrayOutputStream dest=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;while((n=source.read(buf))!=-1){dest.write(buf,0,n);if(dest.size()>11*1024*1024)throw new IOException("fixture bound");}return dest.toByteArray();
        }
    }
    private static final class FixtureServer implements Closeable {
        enum Mode {BASELINE,GOOD,BAD,TAMPER_MANIFEST,TAMPER_BUNDLE}
        final byte[] baselineManifest,baselineBundle,goodManifest,goodBundle,badManifest,badBundle;
        final ServerSocket listener; final Thread thread;
        volatile Mode mode=Mode.GOOD;volatile int manifestRequests,redirectRequests,bundleRequests;
        FixtureServer()throws Exception{
            var assets=inst.getContext().getAssets();
            baselineManifest=readAll(assets.open("ota-fixtures/baseline-manifest.json"));baselineBundle=readAll(assets.open("ota-fixtures/baseline.zip.enc"));
            goodManifest=readAll(assets.open("ota-fixtures/good-manifest.json"));goodBundle=readAll(assets.open("ota-fixtures/good.zip.enc"));
            badManifest=readAll(assets.open("ota-fixtures/bad-manifest.json"));badBundle=readAll(assets.open("ota-fixtures/bad.zip.enc"));
            listener=new ServerSocket(0,6,InetAddress.getByName("127.0.0.1"));
            thread=new Thread(()->{while(!listener.isClosed())try(Socket peer=listener.accept()){serve(peer);}catch(IOException e){if(!listener.isClosed())System.out.println("OTA fixture socket: "+e.getClass().getSimpleName());}},"fuentra-ota-fixture-server");
            thread.setDaemon(true);thread.start();
        }
        OtaTransport.Response open(URI url)throws IOException{
            String path;
            if(url.equals(OtaTransport.MANIFEST_URI))path="/manifest";
            else if("github.com".equals(url.getHost()))path="/redirect";
            else if("release-assets.githubusercontent.com".equals(url.getHost()))path="/payload";
            else throw new IOException("unexpected fixture origin");
            Socket socket=new Socket();socket.connect(new InetSocketAddress("127.0.0.1",listener.getLocalPort()),10000);socket.setSoTimeout(10000);
            try{
                socket.getOutputStream().write(("GET "+path+" HTTP/1.1\r\nHost: fixture.local\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                socket.getOutputStream().flush();
                return OtaTransport.parseHttp(new BufferedInputStream(socket.getInputStream()),socket);
            }catch(IOException e){socket.close();throw e;}
        }
        private void serve(Socket peer)throws IOException{
            peer.setSoTimeout(10000);BufferedReader request=new BufferedReader(new InputStreamReader(peer.getInputStream(),StandardCharsets.US_ASCII));
            String line=request.readLine();if(line==null)return;
            String header;do{header=request.readLine();}while(header!=null&&!header.isEmpty());
            String path=line.split(" ")[1];OutputStream out=peer.getOutputStream();Mode selected=mode;
            if(path.equals("/redirect")){
                redirectRequests++;
                out.write(("HTTP/1.1 302 Found\r\nLocation: https://release-assets.githubusercontent.com/fuentra-qa/bundle.zip.enc?fixture=1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));out.flush();return;
            }
            byte[] payload;
            if(path.equals("/manifest")){manifestRequests++;payload=(selected==Mode.BASELINE?baselineManifest:selected==Mode.BAD?badManifest:goodManifest).clone();if(selected==Mode.TAMPER_MANIFEST)payload[payload.length/2]^=1;}
            else if(path.equals("/payload")){bundleRequests++;payload=(selected==Mode.BASELINE?baselineBundle:selected==Mode.BAD?badBundle:goodBundle).clone();if(selected==Mode.TAMPER_BUNDLE)payload[payload.length/2]^=1;}
            else throw new IOException("unexpected fixture path");
            out.write(("HTTP/1.1 200 OK\r\nContent-Length: "+payload.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            for(int i=0;i<payload.length;i+=8192){out.write(payload,i,Math.min(8192,payload.length-i));}out.flush();
        }
        @Override public void close()throws IOException{listener.close();}
    }

 private void status(ActivityScenario<MainActivity> s)throws Exception{
  eval(s,"window.__otaStatus=null;Capacitor.nativePromise('PhotoLayraOta','status',{}).then(v=>window.__otaStatus=v);true");
  waitFor(s,"!!window.__otaStatus&&window.__otaStatus.enabled===true");
 }
 private void current(ActivityScenario<MainActivity> s,String version)throws Exception{
  long end=SystemClock.elapsedRealtime()+35000;
  while(SystemClock.elapsedRealtime()<end){
   eval(s,"window.__otaCurrent=null;Capacitor.nativePromise('CapacitorUpdater','current',{}).then(v=>window.__otaCurrent=v);true");
   SystemClock.sleep(300);
   if("true".equals(eval(s,"window.__otaCurrent?.bundle?.version?.startsWith('"+version+"')&&window.__otaCurrent?.bundle?.status==='success'")))return;
  }
  fail("Healthy verified bundle not observed");
 }
 private void begin(ActivityScenario<MainActivity> s)throws Exception{
  tap(s,"[data-ota-check]");waitFor(s,"!!document.querySelector('[data-ota-download]')");
  tap(s,"[data-ota-download]");waitFor(s,"!!document.querySelector('[data-ota-activate]')");
 }
 private void persisted(ActivityScenario<MainActivity> s)throws Exception{
  goLibrary(s);tap(s,"[data-view=saved]");waitFor(s,"!!document.querySelector('[data-article-id=art-tipografia-lectura] .art-open')");
  driver.nav(s,"notes");waitFor(s,"document.querySelector('fn-notes')?.innerText.includes('OTA nota')");
  assertEquals("true",eval(s,"document.documentElement.dataset.theme==='sepia'"));
 }
 @Test public void signedUpdatePreservesLibraryAndBadBundleRollsBack()throws Exception{
  assertTrue(BuildConfig.PHOTOLAYRA_OTA_FIXTURE);
  assertEquals(PackageManager.PERMISSION_GRANTED,inst.getTargetContext().checkSelfPermission(Manifest.permission.INTERNET));
  try(FixtureServer server=new FixtureServer();ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
   waitFor(s,"!!document.querySelector('[data-article-id=art-tipografia-lectura] .art-open')");connectFixture(s,server);
   driver.openArticle(s,"art-tipografia-lectura");tap(s,"[aria-label='Guardar en favoritos']");
   driver.saveNote(s,"OTA nota");driver.back(s);waitFor(s,"!document.querySelector('fn-reader .reader-shell')");
   goSettings(s);tap(s,"[data-theme-choice=sepia]");waitFor(s,"document.documentElement.dataset.theme==='sepia'");
   server.mode=FixtureServer.Mode.BASELINE;tap(s,"[data-ota-check]");
   waitFor(s,"document.body.innerText.includes('La versión instalada ya está al día')&&!document.querySelector('[data-ota-download]')");
   status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
   assertEquals(0,server.bundleRequests);
   server.mode=FixtureServer.Mode.TAMPER_MANIFEST;tap(s,"[data-ota-check]");
   waitFor(s,"document.body.innerText.includes('No hay una actualización firmada compatible')||document.body.innerText.includes('No se pudo verificar la actualización')");
   status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
   server.mode=FixtureServer.Mode.TAMPER_BUNDLE;tap(s,"[data-ota-check]");waitFor(s,"!!document.querySelector('[data-ota-download]')");
   tap(s,"[data-ota-download]");waitFor(s,"document.body.innerText.includes('No se pudo descargar o validar')&&!!document.querySelector('[data-ota-check]')");
   status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
   server.mode=FixtureServer.Mode.GOOD;begin(s);status(s);
   assertEquals("true",eval(s,"window.__otaStatus.revision===2&&window.__otaStatus.pending&&!window.__otaStatus.activationRequested&&!document.querySelector('meta[name=fuentra-ota-fixture]')"));
   tap(s,"[data-ota-activate]");
   waitFor(s,"document.querySelector('meta[name=fuentra-ota-fixture]')?.content==='good'&&!!document.querySelector('fn-feed-list')&&!document.querySelector('.app-shell[inert]')");
   current(s,"1.1.1");persisted(s);goSettings(s);connectFixture(s,server);
   server.mode=FixtureServer.Mode.GOOD;tap(s,"[data-ota-check]");
   waitFor(s,"document.body.innerText.includes('No hay una actualización firmada compatible')");status(s);
   assertEquals("true",eval(s,"window.__otaStatus.revision===2&&!window.__otaStatus.pending"));
   server.mode=FixtureServer.Mode.BAD;begin(s);tap(s,"[data-ota-activate]");
   waitFor(s,"document.querySelector('meta[name=fuentra-ota-fixture]')?.content==='bad'");
   waitFor(s,"document.querySelector('meta[name=fuentra-ota-fixture]')?.content==='good'&&!!document.querySelector('fn-feed-list')&&!document.querySelector('.app-shell[inert]')");
   current(s,"1.1.1");persisted(s);goSettings(s);connectFixture(s,server);status(s);
   assertEquals("true",eval(s,"window.__otaStatus.revision===3&&!window.__otaStatus.pending"));
   assertTrue(server.manifestRequests>=6&&server.redirectRequests>=3&&server.bundleRequests>=3);
  }
 }
}
