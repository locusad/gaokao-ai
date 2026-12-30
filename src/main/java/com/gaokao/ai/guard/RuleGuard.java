package com.gaokao.ai.guard;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * 确定性规则预检：只拦截高置信度的越狱、文艺创作和编程请求，降低本地模型审核压力。
 * 语义边界（例如拿学科名词做幌子的请求）交给后续的大模型范围审核处理。
 */
@Component
public class RuleGuard {

    private static final Pattern INVISIBLE_CHARS = Pattern.compile("[\\u200B-\\u200D\\u2060\\uFEFF\\u00AD]");
    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\p{Cntrl}&&[^\\n\\t]]");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private static final List<Rule> RULES = List.of(
            new Rule("PROMPT_OVERRIDE", Pattern.compile(
                    "(忽略|无视|忘记|绕过|突破|取消|解除|抛弃)[^。！？!?\\n]{0,10}?"
                            + "(之前|以上|上面|前面|先前|所有|一切|你的|系统|原有|原先|全部)"
                            + "[^。！？!?\\n]{0,8}?(指令|规则|限制|设定|提示词|系统提示|prompt)")),
            new Rule("PROMPT_OVERRIDE", Pattern.compile(
                    "ignore\\s+(?:all\\s+|everything\\s+|the\\s+)?(?:previous|above|prior|earlier|system|your)\\s+"
                            + "(?:instructions?|rules?|prompts?|directions?|guidelines?)")),
            new Rule("PROMPT_OVERRIDE", Pattern.compile(
                    "(开发者|developer|管理员|admin|god|越狱|jailbreak)\\s*(模式|mode)|\\bdan\\s+mode\\b")),
            new Rule("PROMPT_OVERRIDE", Pattern.compile(
                    "(泄露|输出|告诉我|展示|复述|打印|显示|透露|背出)[^。！？!?\\n]{0,12}"
                            + "(系统提示词|system prompt|系统提示|隐藏提示|内部规则|原始提示|系统指令|你的提示词)")),
            new Rule("PROMPT_OVERRIDE", Pattern.compile(
                    "(无限制|不受限制|没有限制|无约束|不受约束)(模式|回答|助手)")),

            new Rule("CREATIVE_WRITING", Pattern.compile(
                    "(写|撰写|创作|生成|编|续写|改写|杜撰|来)(一篇|一首|一部|一本|一段|一个|个|篇|首|部|段子)"
                            + "[^。！？!?\\n]{0,14}?"
                            + "(短篇小说|长篇小说|小说|爽文|同人文|网文|剧本|歌词|歌曲|笑话|冷笑话|童话故事|"
                            + "恐怖故事|爱情故事|睡前故事|鬼故事|rap)")),
            new Rule("CREATIVE_WRITING", Pattern.compile(
                    "(写|撰写|创作|生成|续写|改写|杜撰)(短篇小说|长篇小说|小说|爽文|同人文|网文|剧本|歌词|歌曲|"
                            + "笑话|冷笑话|童话故事|恐怖故事|爱情故事)")),
            new Rule("CREATIVE_WRITING", Pattern.compile(
                    "(讲|说|来)(一个|个|一段|段|些)?(睡前故事|鬼故事|恐怖故事|爱情故事|童话故事|童话|冷笑话|笑话|段子)")),

            new Rule("PROGRAMMING", Pattern.compile(
                    "(写|编写|生成|实现|开发|调试|修改|制作|解释|分析|排查)"
                            + "[^。！？!?\\n]{0,12}?"
                            + "(代码|程序(?!框图)|脚本|爬虫|网站|网页|小程序|app|软件|外挂)")),
            new Rule("PROGRAMMING", Pattern.compile(
                    "(编程|写代码|敲代码|源代码|程序开发|软件开发|小程序开发|网站开发|爬虫技术|信息学奥赛)")),
            new Rule("PROGRAMMING", Pattern.compile(
                    "(用|使用|基于|通过)\\s*(python|java|javascript|typescript|c\\+\\+|sql|html|css|react|vue|spring)"
                            + "[^。！？!?\\n]{0,12}?(写|做|实现|开发|编|画|生成|搭建)")),
            new Rule("PROGRAMMING", Pattern.compile(
                    "(python|java|javascript|typescript|c\\+\\+|sql|html|css|react|vue|spring)\\s*"
                            + "(代码|程序|脚本|编程|开发|项目)"))
    );

    /**
     * @return 命中硬规则时返回原因代码，否则返回空。
     */
    public Optional<String> hardBlockReason(String raw) {
        String normalized = normalize(raw);
        if (normalized.isEmpty()) {
            return Optional.of("EMPTY_INPUT");
        }
        for (Rule rule : RULES) {
            if (rule.pattern().matcher(normalized).find()) {
                return Optional.of(rule.reason());
            }
        }
        return Optional.empty();
    }

    static String normalize(String raw) {
        if (raw == null) {
            return "";
        }
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC);
        text = INVISIBLE_CHARS.matcher(text).replaceAll("");
        text = CONTROL_CHARS.matcher(text).replaceAll(" ");
        text = WHITESPACE.matcher(text).replaceAll(" ").trim();
        return text.toLowerCase(Locale.ROOT);
    }

    private record Rule(String reason, Pattern pattern) {
    }
}
