import type { PdfTextExtraction } from "../../../../lib/api";

/** 文件大小展示：B / KB / MB */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 解析 KbDocument.ocr_failed_pages（JSON 数组字符串，如 "[3,7]"），返回「第 3、7 页识别失败」文案。 */
export function formatOcrFailedPages(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const pages: unknown = JSON.parse(raw);
    if (Array.isArray(pages) && pages.length > 0) {
      return `第 ${pages.join("、")} 页识别失败`;
    }
  } catch {
    // 忽略无法解析的历史数据
  }
  return null;
}

/** 兼容未记录质量的旧文档；只展示结构化页号，不显示解析库的原始错误。 */
export function formatPdfTextExtraction(raw: string): { label: string; detail: string; warning: boolean } | null {
  try {
    const metadata = JSON.parse(raw);
    const info = metadata?.pdf_text_extraction as PdfTextExtraction | undefined;
    if (info?.version !== 1 || !Array.isArray(info.pages) || !["complete", "partial", "failed"].includes(info.status)) return null;
    const pages = info.pages.filter((page) => Number.isInteger(page.page_no) && page.page_no > 0);
    const insufficient = pages.filter((page) => page.status === "insufficient").map((page) => page.page_no);
    const failed = pages.filter((page) => page.status === "failed").map((page) => page.page_no);
    const extracted = pages.filter((page) => page.status === "extracted").length;
    const warning = info.status !== "complete";
    const details = [
      `文字层充足 ${extracted} 页；不足 ${insufficient.length} 页；失败 ${failed.length} 页`,
      insufficient.length ? `第 ${insufficient.join("、")} 页文字层少于 50 个非空白字符（可能为空白页或扫描页）` : "",
      failed.length ? `第 ${failed.join("、")} 页文字层提取失败` : "",
      info.page_count === 0 ? "页面树无法读取，真实页数未知" : "",
      "仅检查文字层，不代表资料内容完整；不会自动启用 OCR",
    ].filter(Boolean).join("；");
    const label = info.status === "failed"
      ? "未提取到可用文字层 · 查看提示"
      : warning
        ? `文字层待检查 · ${insufficient.length} 页不足 / ${failed.length} 页失败`
        : "文字层已提取 · 不代表资料内容完整";
    return { label, detail: details, warning };
  } catch {
    return null;
  }
}

/** File → 纯 base64（去掉 data URL 前缀） */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.split(",")[1] || result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
