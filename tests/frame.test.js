const test = require("node:test");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {execFileSync} = require("node:child_process");

test("browser saves coalesce during input and retry after a failed write", () => {
  const patch = fs.readFileSync(require.resolve("../scripts/patch-frame-cost.js"), "utf8");
  const extract = (start, end) => {
    const i = patch.indexOf(start), j = patch.indexOf(end, i);
    if (i < 0 || j < 0) throw Error("Missing browser save code");
    return patch.slice(i,j).replaceAll("${hosted}.", "");
  };
  const methods = extract("private String pendingOptions;", "public void save() {\x60");
  const save = extract("if (${hosted}.browserOptionsWriter", "if (!writeOptionsFile")
    .replace("net.lax1dude.eaglercraft.v1_8.EagRuntime.", "");
  const source = `import java.util.*;
import java.nio.charset.StandardCharsets;
class SaveTest {
  List<String> writes = new ArrayList<>(), backups = new ArrayList<>();
  int broadcasts, errors;
  boolean fail;
  SaveTest LOGGER = this;
  java.io.File optionsFile = new java.io.File("options.txt");
  void error(String msg, Exception e) { errors++; }
  void broadcastOptions() { broadcasts++; }
  void setStorage(String key, String value) { backups.add(value); }
  java.util.function.BiConsumer<String,byte[]> browserOptionsWriter = (p,b) -> {
    if (fail) throw new IllegalStateException();
    writes.add(new String(b, StandardCharsets.UTF_8));
  };
  ${methods}
  void save(String optionsText) {
    String compressedOptions = optionsText;
    ${save}
  }
  public static void main(String[] args) {
    var t = new SaveTest();
    t.beginBrowserInput();
    t.save("a"); t.save("b");
    if (!t.writes.isEmpty() || !t.backups.equals(List.of("a","b"))) throw new AssertionError();
    t.finishBrowserInput();
    t.save("b");
    t.fail = true; t.save("c");
    t.fail = false; t.save("c");
    t.beginBrowserInput(); t.save("d"); t.save("c"); t.finishBrowserInput();
    if (!t.writes.equals(List.of("b","c")) || t.errors != 1 || t.broadcasts != 7)
      throw new AssertionError(t.writes);
  }
}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"options-"));
  const file = path.join(tmp,"SaveTest.java");
  try {
    fs.writeFileSync(file,source);
    execFileSync("java",[file],{timeout:30000});
  } finally {
    fs.rmSync(file,{force:true});
    fs.rmdirSync(tmp);
  }
});

test("terrain layouts preserve offsets, fall back for multiple slots and retire with buffers", () => {
  const patch = fs.readFileSync(require.resolve("../scripts/patch-frame-cost.js"), "utf8");
  const cache = patch.slice(patch.indexOf("private final Entry[] sections"),patch.lastIndexOf("private void setupCombinedAttributes("));
  const source = `class WebGL2VertexArray {
    static class VertexFormat {}
    static class WebGL2Buffer { WebGL2VertexArray sectionOwner; }
    record GpuBufferSlice(WebGL2Buffer buffer,long offset) {}
    static class Entry {
      int id;
      Entry(int n){id=n;}
      WebGL2Buffer sectionVertex,sectionIndex;
      int lastBaseVertex;
      VertexFormat[] lastVertexBindings;
    }
    WebGL2VertexArray gl=this;
    int live, peak, serial, setups;
    int createVertexArray(){peak=Math.max(peak,++live);return ++serial;}
    void deleteVertexArray(int id){live--;}
    void bindVertexArray(int id){}
    Entry bindVertexArray(VertexFormat[] f,GpuBufferSlice[] s,int base,Entry prev){return null;}
    void setupCombinedAttributes(Entry e,VertexFormat[] f,boolean fresh,GpuBufferSlice[] s,int base){setups++;}
    ${cache}
    public static void main(String[] args){
      var t=new WebGL2VertexArray();
      var v=new WebGL2Buffer();
      var idx=new WebGL2Buffer();
      var f=new VertexFormat[]{new VertexFormat(),null};
      var s=new GpuBufferSlice[]{new GpuBufferSlice(v,0)};
      for(int i=0;i<100;i++)t.bindSection(f,s,0,idx);
      if(t.setups!=1)throw new AssertionError("no reuse");
      for(int i=0;i<4096;i++){
        Entry e=t.bindSection(f,s,4*i,idx);
        if(e.lastBaseVertex!=4*i||e.sectionVertex!=v||e.lastVertexBindings!=f)throw new AssertionError();
      }
      if(t.peak>128||t.live<1)throw new AssertionError("unbounded");
      idx.sectionOwner.releaseSections(idx);
      if(t.live!=0)throw new AssertionError("stale indices");
      t.bindSection(f,s,0,idx);
      v.sectionOwner.releaseSections(v);
      if(t.live!=0)throw new AssertionError("stale vertices");
      f[1]=new VertexFormat();
      if(t.bindSection(f,s,0,idx)!=null)throw new AssertionError("multiple slots");
    }
  }`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"terrain-"));
  const file = path.join(tmp,"WebGL2VertexArray.java");
  try {
    fs.writeFileSync(file,source);
    execFileSync("java",[file],{timeout:30000});
  } finally {
    fs.rmSync(file,{force:true});
    fs.rmdirSync(tmp);
  }
});
