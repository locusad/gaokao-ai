import com.gaokao.ai.catalog.Subject;
import com.gaokao.ai.catalog.SubjectModule;
import com.gaokao.ai.catalog.SubjectModuleCatalog;
import com.gaokao.ai.chat.PromptLibrary;
import com.gaokao.ai.guard.RuleGuard;
import com.gaokao.ai.guard.ScopeGuard;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;

/**
 * One-off exporter: copies the Java catalog and prompts into the Workers AI port.
 * Run from the project root after `mvn -q -DskipTests compile`:
 *   javac -encoding UTF-8 -cp target/classes -d target/export target/ExportCfData.java
 *   java -cp "target/classes;target/export" ExportCfData cloudflare/src/generated.json
 */
public class ExportCfData {
    public static void main(String[] args) throws Exception {
        StringBuilder out = new StringBuilder();
        out.append("{\"catalog\":{\"subjects\":[");
        boolean firstSubject = true;
        for (Subject subject : new SubjectModuleCatalog().subjects()) {
            if (!firstSubject) out.append(',');
            firstSubject = false;
            out.append("{\"id\":").append(q(subject.id()))
               .append(",\"name\":").append(q(subject.name()))
               .append(",\"icon\":").append(q(subject.icon()))
               .append(",\"color\":").append(q(subject.color()))
               .append(",\"tagline\":").append(q(subject.tagline()))
               .append(",\"modules\":[");
            boolean firstModule = true;
            for (SubjectModule module : subject.modules()) {
                if (!firstModule) out.append(',');
                firstModule = false;
                out.append("{\"id\":").append(q(module.id()))
                   .append(",\"subjectId\":").append(q(module.subjectId()))
                   .append(",\"subjectName\":").append(q(module.subjectName()))
                   .append(",\"name\":").append(q(module.name()))
                   .append(",\"description\":").append(q(module.description()))
                   .append(",\"placeholder\":").append(q(module.placeholder()))
                   .append(",\"suggestions\":").append(stringArray(module.suggestions()))
                   .append(",\"prompt\":").append(q(module.prompt()))
                   .append('}');
            }
            out.append("]}");
        }
        out.append("]},\"scopePrompts\":{\"gate\":")
           .append(q(staticString(ScopeGuard.class, "GATE_PROMPT")))
           .append(",\"audit\":").append(q(staticString(ScopeGuard.class, "AUDIT_PROMPT")))
           .append("},\"answerPrompts\":{\"normalBase\":")
           .append(q(staticString(PromptLibrary.class, "NORMAL_BASE")))
           .append(",\"teacher\":").append(q(staticString(PromptLibrary.class, "TEACHER_PROMPT")))
           .append("},\"rules\":[");
        Field rulesField = RuleGuard.class.getDeclaredField("RULES");
        rulesField.setAccessible(true);
        List<?> rules = (List<?>) rulesField.get(new RuleGuard());
        boolean firstRule = true;
        for (Object rule : rules) {
            if (!firstRule) out.append(',');
            firstRule = false;
            Class<?> type = rule.getClass();
            Field reasonField = type.getDeclaredField("reason");
            Field patternField = type.getDeclaredField("pattern");
            reasonField.setAccessible(true);
            patternField.setAccessible(true);
            Pattern pattern = (Pattern) patternField.get(rule);
            out.append("{\"reason\":").append(q((String) reasonField.get(rule)))
               .append(",\"pattern\":").append(q(pattern.pattern())).append('}');
        }
        out.append("]}");
        Path target = Path.of(args[0]);
        Files.createDirectories(target.getParent());
        String json = out.toString();
        if (args[0].endsWith(".js")) {
            json = "// Generated from the Java catalog and guard prompts. Do not edit by hand.\n"
                    + "export default " + json + ";\n";
        }
        Files.writeString(target, json, StandardCharsets.UTF_8);
        System.out.println("wrote " + target.toAbsolutePath() + " (" + json.length() + " chars)");
    }

    private static String staticString(Class<?> type, String fieldName) throws Exception {
        Field field = type.getDeclaredField(fieldName);
        field.setAccessible(true);
        return (String) field.get(null);
    }

    private static String stringArray(List<String> values) {
        StringBuilder out = new StringBuilder("[");
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) out.append(',');
            out.append(q(values.get(i)));
        }
        return out.append(']').toString();
    }

    private static String q(String value) {
        if (value == null) return "null";
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '\\' -> out.append("\\\\");
                case '"' -> out.append("\\\"");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        return out.append('"').toString();
    }
}
