<script setup lang="ts">
import { ref } from "vue";
import { MessageCircle, ChevronDown, ChevronUp, Loader2 } from "lucide-vue-next";
import type { AskConversationItem } from "../kbTypes";

defineProps<{
  conversation: AskConversationItem[];
  asking: boolean;
  docCount: number;
  chunkCount: number;
}>();

// 当前展开「检索详情」的消息下标（仅影响展示）
const showRetrievalDetails = ref<number | null>(null);

function toggleRetrievalDetails(index: number) {
  showRetrievalDetails.value = showRetrievalDetails.value === index ? null : index;
}
</script>

<template>
  <div class="conversation">
    <div v-if="conversation.length === 0" class="empty-chat">
      <MessageCircle :size="40" class="empty-chat-icon" />
      <p class="empty-chat-title">向 RAG 提问，AI 将基于检索到的内容回答</p>
      <p class="empty-chat-sub">{{ docCount }} 文档 · {{ chunkCount }} 切片可供检索</p>
    </div>
    <template v-else>
      <div
        v-for="(msg, i) in conversation"
        :key="i"
        class="msg-row"
        :class="msg.role === 'user' ? 'right' : 'left'"
      >
        <div class="msg-bubble" :class="msg.role === 'user' ? 'user' : 'assistant'">
          <p class="msg-text">{{ msg.content }}</p>
          <div v-if="msg.sources && msg.sources.length > 0" class="sources">
            <div class="sources-title">引用来源</div>
            <div v-for="(s, si) in msg.sources" :key="si" class="source-card">
              <div class="source-head">
                <span class="source-name">{{ s.filename }}</span>
                <span class="source-score">{{ (s.score * 100).toFixed(1) }}%</span>
              </div>
              <p class="source-snippet">{{ s.snippet }}</p>
            </div>
          </div>
          <div v-if="msg.retrievalDetails && msg.retrievalDetails.length > 0" class="details">
            <button type="button" class="details-toggle" @click="toggleRetrievalDetails(i)">
              <ChevronUp v-if="showRetrievalDetails === i" :size="10" />
              <ChevronDown v-else :size="10" />
              检索详情 ({{ msg.retrievalDetails.length }})
            </button>
            <div v-if="showRetrievalDetails === i" class="details-list">
              <div v-for="(rd, rdi) in msg.retrievalDetails" :key="rdi" class="detail-card">
                <div class="detail-head">
                  <div class="detail-name-wrap">
                    <span class="detail-name">{{ rd.filename }}</span>
                    <span v-if="rd.symbol_name" class="symbol-pill">{{ rd.symbol_name }}</span>
                  </div>
                  <span class="detail-score">{{ (rd.score * 100).toFixed(1) }}%</span>
                </div>
                <div class="detail-scores">
                  <span v-if="rd.vector_score != null" class="vector-score">
                    向量: {{ (rd.vector_score * 100).toFixed(1) }}%
                  </span>
                  <span v-if="rd.keyword_score != null" class="keyword-score">
                    关键词: {{ (rd.keyword_score * 100).toFixed(1) }}%
                  </span>
                </div>
                <p class="detail-snippet">{{ rd.snippet }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
    <div v-if="asking" class="msg-row left">
      <div class="msg-bubble assistant">
        <div class="asking-row">
          <Loader2 :size="16" class="spin" />正在检索 RAG 并生成回答...
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.conversation {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}
.empty-chat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 0;
  color: var(--el-text-color-secondary);
}
.empty-chat-icon {
  color: var(--el-text-color-placeholder);
  opacity: 0.5;
}
.empty-chat-title {
  margin: 12px 0 0;
  font-size: 14px;
}
.empty-chat-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.msg-row {
  display: flex;
  &.right { justify-content: flex-end; }
  &.left { justify-content: flex-start; }
}
.msg-bubble {
  max-width: 80%;
  border-radius: 12px;
  padding: 12px 16px;
  font-size: 14px;
  &.user {
    background: var(--el-color-primary);
    color: #fff;
  }
  &.assistant {
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
}
.msg-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
.sources {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
}
.sources-title {
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--el-text-color-secondary);
}
.source-card {
  border-radius: 8px;
  background: color-mix(in srgb, var(--app-surface) 80%, transparent);
  padding: 8px;
  font-size: 12px;
}
.source-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.source-name {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.source-score { color: var(--el-text-color-secondary); }
.source-snippet {
  margin: 2px 0 0;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--el-text-color-secondary);
}
.details {
  margin-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 8px;
}
.details-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  padding: 0;
  font-size: 10px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  &:hover { color: var(--el-text-color-primary); }
}
.details-list {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.detail-card {
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--app-surface) 60%, transparent);
  padding: 8px;
  font-size: 12px;
}
.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.detail-name-wrap {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}
.detail-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.symbol-pill {
  flex-shrink: 0;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  padding: 2px 4px;
  font-size: 9px;
  color: var(--el-color-primary);
}
.detail-score {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.detail-scores {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 9px;
  color: var(--el-text-color-secondary);
}
.vector-score { color: var(--el-color-primary); }
.keyword-score { color: var(--el-color-success); }
.detail-snippet {
  margin: 2px 0 0;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}
.asking-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
