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
