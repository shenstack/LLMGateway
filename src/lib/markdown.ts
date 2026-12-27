import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import hljs from "highlight.js";

/**
 * Markdown 渲染：GFM 语义 + 代码高亮 + HTML 白名单净化。
 * 对齐原 react-markdown 管道（remark-gfm + rehype-raw + rehype-sanitize）：
 * - html=false（默认）：原始 HTML 按纯文本转义显示（react-markdown 默认行为，更新弹窗场景）；
 * - html=true：解析内嵌 HTML 后经 DOMPurify 白名单过滤（Wiki 场景，阻止 iframe/form/script 等进入 DOM）。
 */
const md: InstanceType<typeof MarkdownIt> = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  highlight(code: string, lang: string): string {
    const language = lang && hljs.getLanguage(lang) ? lang : undefined;
    if (language) {
      try {
        return `<pre class="hljs-code"><code>${hljs.highlight(code, { language }).value}</code></pre>`;
      } catch {
        /* 落到默认转义 */
      }
    }
    return `<pre class="hljs-code"><code>${md.utils.escapeHtml(code)}</code></pre>`;
  },
});

// 链接统一新窗口打开：更新弹窗等场景的外链不应替换站内应用（DOMPurify 已放行 target/rel）
const renderLinkOpen: NonNullable<typeof md.renderer.rules.link_open> =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noreferrer");
  return renderLinkOpen(tokens, idx, options, env, self);
};

export function renderMarkdown(source: string, options?: { html?: boolean }): string {
  if (options?.html) md.set({ html: true });
  const rendered = md.render(source ?? "");
  if (options?.html) md.set({ html: false });
  return DOMPurify.sanitize(rendered, {
    ALLOWED_TAGS: [
      "h1","h2","h3","h4","h5","h6","p","a","ul","ol","li","blockquote","pre","code",
      "table","thead","tbody","tr","th","td","hr","br","strong","em","del","img","span","div","input","sup",
    ],
    ALLOWED_ATTR: ["href","src","alt","title","class","target","rel","align","type","checked","disabled","start"],
    // 协议限制走 DOMPurify 默认 URI 白名单（http/https/mailto 等，javascript:/data: 已被拒绝）
  });
}
