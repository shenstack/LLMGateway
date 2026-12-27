import type { KbRagAnswer, KbRetrievalDetail } from "../../../../lib/api";

/** RAG 详情页签键（与原版 KbTab 对齐） */
export type KbTab = "documents" | "sources" | "search" | "ask" | "settings" | "index" | "mcp";

/** 问答会话中的单条消息（含引用来源与检索详情） */
export interface AskConversationItem {
  role: "user" | "assistant";
  content: string;
  sources?: KbRagAnswer["sources"];
  retrievalDetails?: KbRetrievalDetail[] | null;
}
