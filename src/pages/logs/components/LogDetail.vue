<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { CSSProperties } from "vue";
import {
  AlertCircle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Eye, ScrollText, Search, ShieldAlert, Wrench,
} from "lucide-vue-next";
import { logApi } from "../../../lib/api";
import type { LogPromptPart, RequestLog, SecurityFinding } from "../../../types";
import { writeClipboard } from "../../../lib/runtime";
import { requestLogSource, responseLogSource } from "../../../lib/auditLog";
import AuditTextPanel from "../../../components/logs/AuditTextPanel.vue";
import PromptPartsBadges from "../../../components/logs/PromptPartsBadges.vue";
import AttemptsCard from "../../../components/logs/AttemptsCard.vue";
import { PART_ORDER } from "../../../components/logs/promptPartsMeta";
import DetailMetaCards from "./DetailMetaCards.vue";
import RiskBadge from "./RiskBadge.vue";
import RequestMessagesList from "./RequestMessagesList.vue";
import ResponseChoicesList from "./ResponseChoicesList.vue";
import {
  BRIEF_MARKER_KEY, choicesFromStreamSegments, collectAllToolNames, getRiskMeta, getRoleMeta,
  normalizeResponsesInputItem, riskStyle, roleBg, roleColor,
} from "../logHelpers";
import type { ResponsesInputItem } from "../logHelpers";

/** 单条日志详情：指标卡 + 安全审计 + 对话构成 + 请求/响应双 tab（可读视图 / 源数据）。 */
const props = defineProps<{ log: RequestLog }>();

// ─── 安全发现 / 流式内容段懒加载 ────────────────────────────────────────────

const findings = ref<SecurityFinding[]>([]);
watch(
  [() => props.log.id, () => props.log.risk_score],
  ([id, riskScore], _old, onCleanup) => {
    if (riskScore > 0) {
      let cancelled = false;
      onCleanup(() => { cancelled = true; });
      logApi.getSecurityFindings(id)
        .then((rows) => { if (!cancelled) findings.value = rows; })
        .catch(() => { if (!cancelled) findings.value = []; });
    } else {
      findings.value = [];
    }
  },
  { immediate: true },
);

// 流式请求懒加载已生成内容段（detailed 策略下由服务端随落账写入溢出表）
const streamSegments = ref<Array<{ seq: number; content: string }>>([]);
const segmentsLoading = ref(props.log.is_stream);
const segmentsError = ref(false);
const segmentsReload = ref(0);

watch(
  [() => props.log.id, () => props.log.is_stream, segmentsReload],
  ([id, isStream], _old, onCleanup) => {
    let cancelled = false;
    streamSegments.value = [];
    segmentsError.value = false;
    segmentsLoading.value = isStream;
    if (isStream) {
      logApi.getStreamSegments(id)
        .then((segments) => { if (!cancelled) streamSegments.value = segments; })
        .catch(() => { if (!cancelled) segmentsError.value = true; })
        .finally(() => { if (!cancelled) segmentsLoading.value = false; });
    }
    onCleanup(() => { cancelled = true; });
  },
  { immediate: true },
);

const requestSource = computed(() => requestLogSource(props.log.request_body));
const responseSource = computed(() => responseLogSource(props.log.response_choices, streamSegments.value));
const streamSegmentsText = computed(() => streamSegments.value.length > 0 ? responseSource.value.text || "" : "");

// ─── 请求体解析 ─────────────────────────────────────────────────────────────

const parseResult = computed(() => {
  let parsed: Record<string, unknown> | null = null;
  let pretty = props.log.request_body || "";
  let parseError = false;
  try {
    if (props.log.request_body) {
      parsed = JSON.parse(props.log.request_body) as Record<string, unknown>;
      pretty = JSON.stringify(parsed, null, 2) ?? "";
    }
  } catch {
    parseError = true;
  }
  return { parsed, pretty, parseError };
});
const parsedBody = computed(() => parseResult.value.parsed);
const pretty = computed(() => parseResult.value.pretty);
const parseError = computed(() => parseResult.value.parseError);

const sizeLabel = computed(() => {
  const byteSize = props.log.request_body ? new Blob([props.log.request_body]).size : 0;
  return byteSize > 1024 ? `${(byteSize / 1024).toFixed(1)} KB` : `${byteSize} B`;
});

// 「简要」级别把请求消息列表裁到最新 N 条后，会在 JSON 顶层留一个 _wali_brief 标记
// （与后端 BRIEF_MARKER_KEY 同名）。这里读出来告诉用户少看到了什么。
const briefMarker = computed(() => {
  const briefRaw = parsedBody.value?.[BRIEF_MARKER_KEY];
  if (briefRaw && typeof briefRaw === "object") {
    const raw = briefRaw as Record<string, unknown>;
    return {
      omitted: Number(raw.omitted_messages) || 0,
      kept: Number(raw.kept_messages) || 0,
      originalBytes: typeof raw.original_bytes === "number" ? raw.original_bytes : null,
    };
  }
  return null;
});

function formatOriginalBytes(bytes: number): string {
  return bytes > 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`;
}

// Support Chat Completions (messages), Responses array input, and Responses string input.
const messages = computed<Array<Record<string, unknown>>>(() => {
  const parsed = parsedBody.value;
  const rawMessages: Array<Record<string, unknown>> = parsed && Array.isArray(parsed.messages)
    ? parsed.messages as Array<Record<string, unknown>>
    : [];
  const rawInput: ResponsesInputItem[] = parsed && Array.isArray(parsed.input)
    ? parsed.input as ResponsesInputItem[]
    : [];
  if (rawMessages.length > 0) return rawMessages;
  if (typeof parsed?.input === "string") {
    return [{ role: "user", content: parsed.input, _source: "responses" as const, _index: 0 }];
  }
  return rawInput.map(normalizeResponsesInputItem);
});

const messagesExpanded = ref(messages.value.length <= 5);
const allToolNames = computed(() => collectAllToolNames(messages.value));
const modelRequested = computed(() => {
  const m = parsedBody.value?.model;
  return (typeof m === "string" && m) || props.log.model;
});
const stream = computed(() => (parsedBody.value?.stream as boolean | undefined) || false);
const temperature = computed<number | undefined>(() => parsedBody.value?.temperature as number | undefined);
const maxTokens = computed<number | undefined>(() => parsedBody.value?.max_tokens as number | undefined);

// ── Conversation stats ──
const convStats = computed(() => {
  const roles = new Map<string, number>();
  let totalInputChars = 0;
  let hasImage = false;
  for (const msg of messages.value) {
    const role = typeof msg.role === "string" ? msg.role : "unknown";
    const type = typeof msg.type === "string" ? msg.type : "message";
    const r = type === "message" ? role : type;
    roles.set(r, (roles.get(r) || 0) + 1);
    if (typeof msg.content === "string") totalInputChars += msg.content.length;
    if (Array.isArray(msg.content)) {
      for (const b of msg.content as Array<Record<string, unknown>>) {
        if ((b.type === "text" || b.type === "input_text" || b.type === "output_text") && typeof b.text === "string") {
          totalInputChars += b.text.length;
        }
        if (b.type === "image") hasImage = true;
      }
    }
  }
  const roleEntries: Array<[string, number]> = Array.from(roles.entries());
  return { roleEntries, totalInputChars, hasImage, msgCount: messages.value.length };
});

// ── Cost estimate (rough, GPT-4o pricing as reference) ──
const costEstimate = computed(() => {
  const p = props.log.prompt_tokens;
  const c = props.log.completion_tokens;
  // GPT-4o: $2.5/1M input, $10/1M output (rough)
  const inputCost = (p / 1_000_000) * 2.5;
  const outputCost = (c / 1_000_000) * 10;
  const total = inputCost + outputCost;
  if (total < 0.001 && total > 0) return "<$0.001";
  if (total === 0) return "$0";
  return `$${total.toFixed(3)}`;
});

// ── Model mapping display ──
const modelMappingDisplay = computed(() => (
  props.log.upstream_model && props.log.upstream_model !== props.log.model
    ? `${props.log.model} → ${props.log.upstream_model}`
    : null
));

// ─── 响应摘要解析 ───────────────────────────────────────────────────────────

// Parse response choices
const legacyChoices = computed(() => choicesFromStreamSegments(streamSegments.value));

const choicesResult = computed(() => {
  let parsedChoices: Array<Record<string, unknown>> | null = null;
  let prettyChoices = props.log.response_choices || "";
  let choicesParseError = false;
  try {
    if (props.log.response_choices) {
      const choices: unknown = JSON.parse(props.log.response_choices);
      parsedChoices = Array.isArray(choices) ? choices as Array<Record<string, unknown>> : null;
      prettyChoices = JSON.stringify(choices, null, 2) ?? "";
    }
  } catch {
    choicesParseError = true;
  }
  if (!parsedChoices && legacyChoices.value.length) {
    parsedChoices = legacyChoices.value;
    prettyChoices = JSON.stringify(parsedChoices, null, 2) ?? "";
  }
  return { parsedChoices, prettyChoices, choicesParseError };
});
const parsedChoices = computed(() => choicesResult.value.parsedChoices);
const prettyChoices = computed(() => choicesResult.value.prettyChoices);
const choicesParseError = computed(() => choicesResult.value.choicesParseError);
// 模板用非空数组视图（与 `parsedChoices && parsedChoices.length > 0` 等价）
const responseChoices = computed(() => parsedChoices.value ?? []);

const responseChoicesExpanded = ref(!parsedChoices.value || parsedChoices.value.length <= 5);
const activeTab = ref<"request" | "response">("request");
const jsonExpanded = ref(false);
const responseJsonExpanded = ref(false);
const sourceView = ref(false);

// ─── 展开态与复制态（跨 tab 切换保持，与原版一致） ──────────────────────────

const expandedChoices = ref<Set<string>>(new Set());
const expandedMessages = ref<Set<number>>(new Set());
const copyingMessageKey = ref<string | null>(null);
const copyingThinkingKey = ref<string | null>(null);
const copyingContentKey = ref<string | null>(null);

const copyTimers = new Set<ReturnType<typeof setTimeout>>();
function later(fn: () => void, ms: number) {
  const timer = setTimeout(() => {
    copyTimers.delete(timer);
    fn();
  }, ms);
  copyTimers.add(timer);
}
onBeforeUnmount(() => {
  copyTimers.forEach((t) => clearTimeout(t));
  copyTimers.clear();
});

function toggleMessageExpand(i: number) {
  const next = new Set(expandedMessages.value);
  if (next.has(i)) next.delete(i);
  else next.add(i);
  expandedMessages.value = next;
}

async function handleCopyMessage(i: number, text: string) {
  const messageKey = `msg-${i}`;
  try {
    await writeClipboard(text);
    copyingMessageKey.value = messageKey;
    later(() => { copyingMessageKey.value = null; }, 1000);
  } catch {
    copyingMessageKey.value = null;
  }
}

function toggleChoice(key: string) {
  const next = new Set(expandedChoices.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedChoices.value = next;
}

async function handleCopyThinking(i: number, text: string) {
  const thinkingKey = `thinking-${i}`;
  try {
    await writeClipboard(text);
    copyingThinkingKey.value = thinkingKey;
    later(() => { copyingThinkingKey.value = null; }, 1000);
  } catch {
    copyingThinkingKey.value = null;
  }
}

async function handleCopyContent(i: number, text: string) {
  const contentKey = `content-${i}`;
  try {
    await writeClipboard(text);
    copyingContentKey.value = contentKey;
    later(() => { copyingContentKey.value = null; }, 1000);
  } catch {
    copyingContentKey.value = null;
  }
}

// ─── 上下文构成（分类 token 拆分，替代原 PromptPartsData 渲染函数） ──────────

const promptParts = ref<LogPromptPart[] | null>(null);
const promptPartsError = ref(false);

watch(
  [() => props.log.id, () => convStats.value.msgCount],
  ([id, msgCount], _old, onCleanup) => {
    // 无消息时不挂载构成数据（与原版 PromptPartsData 仅在 msgCount > 0 时渲染一致）
    if (msgCount <= 0) return;
    let cancelled = false;
    promptPartsError.value = false;
    logApi.getPromptParts(id)
      .then((rows) => { if (!cancelled) promptParts.value = rows; })
      .catch(() => { if (!cancelled) promptPartsError.value = true; });
    onCleanup(() => { cancelled = true; });
  },
  { immediate: true },
);

const promptPartsView = computed<{ parts: LogPromptPart[]; calibrated: boolean }>(() => {
  const parts = promptParts.value;
  if (promptPartsError.value || !parts) return { parts: [], calibrated: false };
  const nonZero = parts
    .filter((p) => p.tokens > 0)
    .sort((a, b) => {
      const ia = PART_ORDER.indexOf(a.kind);
      const ib = PART_ORDER.indexOf(b.kind);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  if (nonZero.length === 0) return { parts: [], calibrated: false };
  const calibrated = nonZero.some((p) => p.calibrated);
  return { parts: nonZero, calibrated };
});

// 分类数据未就绪/为空时退回 role 计数徽标
const roleBadges = computed(() => convStats.value.roleEntries.map(([role, count]) => {
  const meta = getRoleMeta(role);
  const badgeStyle: CSSProperties = { color: roleColor(meta.tone), backgroundColor: roleBg(meta.tone) };
  return { role, count, meta, badgeStyle };
}));

// ─── 兜底面板标题/按钮文案 ──────────────────────────────────────────────────

const requestFallbackTitle = computed(() => (
  parseError.value ? "保存的请求内容（无法解析）" : `请求 JSON（格式化展示，${sizeLabel.value}）`
));
const requestFallbackCopyLabel = computed(() => (parseError.value ? "复制原文" : "复制格式化 JSON"));
const responseFallbackTitle = computed(() => (
  choicesParseError.value ? "保存的响应摘要（无法解析）" : "响应摘要 JSON（格式化展示）"
));
const responseFallbackCopyLabel = computed(() => (choicesParseError.value ? "复制保存的摘要" : "复制格式化 JSON"));
</script>

<template>
  <div class="log-detail">
    <!-- ── Gateway Metadata Cards ── -->
    <DetailMetaCards
      :log="log"
      :cost-estimate="costEstimate"
      :size-label="sizeLabel"
      :conv-stats="convStats"
      :model-mapping-display="modelMappingDisplay"
      :model-requested="modelRequested"
    />

    <!-- ── 调度尝试时间线（迁移 048） ── -->
    <AttemptsCard :log-id="log.id" />

    <!-- ── 简要级别的截断说明 ── -->
    <div v-if="briefMarker && briefMarker.omitted > 0" class="brief-note">
      <span class="brief-title">简要日志</span>
      <span>
        请求消息列表只保留最新 {{ briefMarker.kept }} 条，已省略较早的 {{ briefMarker.omitted }} 条；
        响应内容与 Token 用量、状态码等统计完整保留。
      </span>
      <span v-if="briefMarker.originalBytes != null" class="brief-orig">
        （原始请求 {{ formatOriginalBytes(briefMarker.originalBytes) }}）
      </span>
    </div>

    <!-- ── Trace ID / 调用来源 ── -->
    <div v-if="log.trace_id || log.downstream_endpoint || log.client_name" class="trace-card">
      <template v-if="log.trace_id">
        <Search :size="14" class="trace-icon" />
        <span class="trace-label">Trace ID:</span>
        <span class="trace-value">{{ log.trace_id }}</span>
      </template>
      <template v-if="log.downstream_endpoint">
        <span class="trace-label">端点:</span>
        <span class="trace-value">{{ log.downstream_endpoint }}</span>
      </template>
      <template v-if="log.client_name">
        <span class="trace-label">调用来源:</span>
        <span class="client-tag">{{ log.client_name }}</span>
      </template>
    </div>

    <!-- ── Security Summary ── -->
    <div v-if="log.risk_score > 0 || log.risk_summary" class="security-card">
      <div class="security-head">
        <div class="security-title-row">
          <ShieldAlert :size="15" class="security-icon" />
          <span class="security-title">安全审计</span>
          <RiskBadge :log="log" />
          <span class="security-action">动作: {{ log.security_action }}</span>
        </div>
        <span v-if="log.sanitized" class="sanitized">已脱敏</span>
      </div>
      <p class="security-summary">{{ log.risk_summary || '未发现明显风险' }}</p>
      <p v-if="log.blocked_reason" class="blocked-reason">阻断原因：{{ log.blocked_reason }}</p>
      <div v-if="findings.length > 0" class="findings-list">
        <div v-for="f in findings" :key="f.id" class="finding-card">
          <div class="finding-head">
            <span class="finding-badge" :style="riskStyle(f.severity)">{{ getRiskMeta(f.severity).label }}</span>
            <span class="finding-title">{{ f.title }}</span>
            <span class="finding-rule">{{ f.rule_id }}</span>
          </div>
          <div v-if="f.description" class="finding-desc">{{ f.description }}</div>
          <div class="finding-meta">
            <span v-if="f.location">位置：{{ f.location }}</span>
            <span v-if="f.evidence_masked">证据：{{ f.evidence_masked }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Tool Tags ── -->
    <div v-if="allToolNames.length > 0" class="tool-tags">
      <Wrench :size="14" class="tool-tags-icon" />
      <span class="tool-tags-label">涉及工具:</span>
      <div class="tool-tags-list">
        <span v-for="name in allToolNames" :key="name" class="tool-tag">
          <Wrench :size="11" />
          {{ name }}
        </span>
      </div>
    </div>

    <!-- ── Conversation composition + prompt parts summary ── -->
    <div v-if="convStats.msgCount > 0" class="composition-row">
      <Eye :size="14" class="composition-icon" />
      <span class="composition-label">对话构成:</span>
      <div class="composition-body">
        <template v-if="promptPartsView.parts.length > 0">
          <!-- 分类 token 徽标（含比例条），替代独立的「上下文构成」卡片 -->
          <PromptPartsBadges
            :parts="promptPartsView.parts"
            :calibrated="promptPartsView.calibrated"
            :has-image="convStats.hasImage"
          />
        </template>
        <template v-else>
          <span v-for="b in roleBadges" :key="b.role" class="role-badge" :style="b.badgeStyle">
            <component :is="b.meta.icon" :size="11" />
            {{ b.meta.label }} ×{{ b.count }}
          </span>
        </template>
      </div>
    </div>

    <!-- ── Request params tags ── -->
    <div class="param-tags">
      <span class="param-tag blue mono">model: {{ modelRequested }}</span>
      <span v-if="stream" class="param-tag emerald">stream</span>
      <span v-if="temperature !== undefined" class="param-tag neutral mono">temp: {{ temperature }}</span>
      <span v-if="maxTokens !== undefined" class="param-tag neutral mono">max: {{ maxTokens }}</span>
      <span v-if="log.is_retry" class="param-tag amber">⚠ retry</span>
      <span v-if="log.mode" class="param-tag neutral mono">mode: {{ log.mode }}</span>
    </div>

    <!-- ── Error ── -->
    <div v-if="log.error_message" class="error-box">
      <AlertCircle :size="14" class="error-icon" />
      <span class="error-text">{{ log.error_message }}</span>
    </div>

    <!-- ── Request / Response Tabs ── -->
    <div class="tabs-card">
      <!-- Tab bar -->
      <div class="tab-bar">
        <button
          type="button"
          class="tab-btn"
          :class="{ 'active-request': activeTab === 'request' }"
          @click="activeTab = 'request'"
        >
          <ArrowUp :size="14" class="tab-icon" :class="{ on: activeTab === 'request' }" />
          请求
          <span v-if="messages.length > 0" class="tab-count" :class="{ on: activeTab === 'request' }">{{ messages.length }}</span>
          <span v-if="activeTab === 'request'" class="tab-underline request" />
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ 'active-response': activeTab === 'response' }"
          @click="activeTab = 'response'"
        >
          <ArrowDown :size="14" class="tab-icon" :class="{ on: activeTab === 'response' }" />
          响应
          <span v-if="responseChoices.length > 0" class="tab-count" :class="{ on: activeTab === 'response' }">{{ responseChoices.length }}</span>
          <span v-if="activeTab === 'response'" class="tab-underline response" />
        </button>
      </div>
      <div class="view-bar">
        <button type="button" class="view-btn" :class="{ active: !sourceView }" :aria-pressed="!sourceView" @click="sourceView = false">
          可读视图
        </button>
        <button type="button" class="view-btn" :class="{ active: sourceView }" :aria-pressed="sourceView" @click="sourceView = true">
          源数据
        </button>
        <div class="view-spacer" />
        <button
          v-if="!sourceView && activeTab === 'request' && log.request_body && messages.length > 0"
          type="button"
          class="json-toggle"
          @click="jsonExpanded = !jsonExpanded"
        >
          {{ jsonExpanded ? '返回消息列表' : '请求 JSON（格式化）' }}
        </button>
        <button
          v-if="!sourceView && activeTab === 'response' && (log.response_choices || legacyChoices.length > 0)"
          type="button"
          class="json-toggle"
          @click="responseJsonExpanded = !responseJsonExpanded"
        >
          {{ responseJsonExpanded ? '返回响应列表' : '响应摘要 JSON' }}
        </button>
      </div>

      <!-- Tab content -->
      <div class="tab-content">
        <template v-if="sourceView && activeTab === 'request'">
          <AuditTextPanel v-bind="requestSource" />
        </template>
        <template v-if="sourceView && activeTab === 'response'">
          <p v-if="segmentsLoading" class="segments-loading">正在加载保存的下游 SSE…</p>
          <div v-else-if="segmentsError" role="alert" class="segments-error">
            源数据加载失败，不能确认是否保存了 SSE。
            <button type="button" class="retry-link" @click="segmentsReload++">重试</button>
          </div>
          <AuditTextPanel v-else v-bind="responseSource" />
        </template>
        <p v-if="!sourceView" class="readable-hint">可读视图为格式化展示，长消息预览可能截断，工具参数可能展开转义；核对保存内容请切换「源数据」。{{ activeTab === 'request' ? '请求入库前会进行日志脱敏，简要日志还可能裁剪消息。' : '响应列表和摘要 JSON 由保存的响应提取重组，不代表原始 HTTP 响应。' }}</p>

        <!-- ── Request Tab Content ── -->
        <template v-if="!sourceView && activeTab === 'request'">
          <template v-if="messages.length > 0">
            <div>
              <div class="section-head">
                <span class="section-title">{{ jsonExpanded ? '请求 JSON（格式化展示）' : `消息列表 (${messages.length} 条)` }}</span>
              </div>
              <AuditTextPanel v-if="jsonExpanded" title="格式化请求" :text="pretty" copy-label="复制格式化 JSON" />
              <div v-else class="messages-box">
                <RequestMessagesList
                  v-if="messagesExpanded"
                  :messages="messages"
                  :expanded-messages="expandedMessages"
                  :copying-message-key="copyingMessageKey"
                  @toggle-expand="toggleMessageExpand"
                  @copy-message="handleCopyMessage"
                />
                <div class="messages-footer">
                  <div v-if="!messagesExpanded" class="footer-text">
                    共 {{ messages.length }} 条消息，点击展开查看详情
                  </div>
                  <button type="button" class="footer-toggle" @click="messagesExpanded = !messagesExpanded">
                    <ChevronDown v-if="messagesExpanded" :size="16" />
                    <ChevronRight v-else :size="16" />
                  </button>
                </div>
              </div>
            </div>
          </template>
          <AuditTextPanel
            v-else-if="log.request_body"
            :title="requestFallbackTitle"
            :text="pretty"
            :copy-label="requestFallbackCopyLabel"
          />
          <div v-else class="no-content">无请求内容记录</div>
          <div v-if="parseError" class="parse-warn">⚠ JSON 解析失败，显示保存的内容</div>
        </template>

        <!-- ── Response Tab Content ── -->
        <template v-if="!sourceView && activeTab === 'response'">
          <template v-if="responseChoices.length > 0">
            <div>
              <div class="section-head">
                <span class="section-title">{{ responseJsonExpanded ? '响应摘要 JSON（格式化展示）' : `响应列表 (${responseChoices.length} 条)` }}</span>
              </div>
              <AuditTextPanel v-if="responseJsonExpanded" title="格式化响应摘要" :text="prettyChoices" copy-label="复制格式化 JSON" />
              <div v-else class="messages-box">
                <ResponseChoicesList
                  v-if="responseChoicesExpanded"
                  :choices="responseChoices"
                  :expanded-choices="expandedChoices"
                  :copying-thinking-key="copyingThinkingKey"
                  :copying-content-key="copyingContentKey"
                  @toggle-choice="toggleChoice"
                  @copy-thinking="handleCopyThinking"
                  @copy-content="handleCopyContent"
                />
                <div class="messages-footer">
                  <div v-if="!responseChoicesExpanded" class="footer-text">
                    共 {{ responseChoices.length }} 条响应，点击展开查看详情
                  </div>
                  <button type="button" class="footer-toggle" @click="responseChoicesExpanded = !responseChoicesExpanded">
                    <ChevronDown v-if="responseChoicesExpanded" :size="16" />
                    <ChevronRight v-else :size="16" />
                  </button>
                </div>
              </div>
            </div>
          </template>
          <AuditTextPanel
            v-else-if="log.response_choices"
            :title="responseFallbackTitle"
            :text="prettyChoices"
            :copy-label="responseFallbackCopyLabel"
          />
          <AuditTextPanel v-else-if="streamSegmentsText" v-bind="responseSource" />
          <div v-else class="no-response">
            <ScrollText :size="32" class="no-response-icon" />
            <p>无响应内容记录</p>
          </div>
          <div v-if="choicesParseError" class="parse-warn">⚠ 响应 JSON 解析失败，显示原始内容</div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.log-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-width: 0;
}

.brief-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 8px;
  row-gap: 4px;
  border-radius: 12px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  padding: 8px 12px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-color-primary-dark-2);
}
.brief-title {
  font-weight: 600;
}
.brief-orig {
  color: var(--el-text-color-secondary);
}

.trace-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 16px;
  row-gap: 4px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px;
}
.trace-icon {
  color: var(--el-text-color-placeholder);
}
.trace-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.trace-value {
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-regular);
  word-break: break-all;
}
.client-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  background: rgba(20, 184, 166, 0.1);
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 500;
  color: #0f766e;
}

.security-card {
  display: flex;
  flex-direction: column;
  min-height: 120px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
  padding: 12px;
}
.security-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.security-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.security-icon {
  color: var(--el-color-warning);
}
.security-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.security-action {
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 2px 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.sanitized {
  font-size: 12px;
  color: var(--el-color-primary);
}
.security-summary {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.blocked-reason {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-color-danger);
}
.findings-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 4px;
}
.finding-card {
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  padding: 8px 12px;
  font-size: 12px;
}
.finding-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.finding-badge {
  border-radius: 999px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 500;
}
.finding-title {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.finding-rule {
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-placeholder);
}
.finding-desc {
  margin-top: 4px;
  color: var(--el-text-color-secondary);
}
.finding-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}

.tool-tags {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tool-tags-icon {
  color: var(--el-color-warning);
}
.tool-tags-label {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.tool-tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.tool-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid var(--el-color-warning-light-7);
  background: var(--el-color-warning-light-9);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  color: var(--el-color-warning);
}

.composition-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.composition-icon {
  flex-shrink: 0;
  color: var(--el-color-primary);
}
.composition-label {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.composition-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.role-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
}

.param-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.param-tag {
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  &.mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  &.blue {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &.emerald {
    border-color: var(--el-color-success-light-7);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }
  &.neutral {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
  }
  &.amber {
    border-color: var(--el-color-warning-light-7);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }
}

.error-box {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  border-radius: 12px;
  border: 1px solid var(--el-color-danger-light-7);
  background: var(--el-color-danger-light-9);
  padding: 12px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.error-icon {
  flex-shrink: 0;
  margin-top: 2px;
}
.error-text {
  min-width: 0;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.tabs-card {
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.tab-bar {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
}
.tab-btn {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  border: none;
  background: transparent;
  padding: 10px 20px;
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover {
    color: var(--el-text-color-regular);
    background: rgba(255, 255, 255, 0.5);
  }
  &.active-request {
    color: var(--el-color-primary);
    background: var(--app-surface);
  }
  &.active-response {
    color: var(--el-color-success);
    background: var(--app-surface);
  }
}
.tab-icon {
  color: var(--el-text-color-placeholder);
  &.on {
    color: inherit;
  }
}
.tab-count {
  border-radius: 999px;
  background: var(--el-fill-color-darker);
  padding: 2px 6px;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--el-text-color-secondary);
  &.on {
    background: var(--el-color-primary-light-8);
    color: var(--el-color-primary);
  }
}
.tab-underline {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  &.request {
    background: var(--el-color-primary);
  }
  &.response {
    background: var(--el-color-success);
  }
}
.view-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 8px 16px;
}
.view-btn {
  border: none;
  border-radius: 6px;
  background: transparent;
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  &:hover {
    color: var(--el-text-color-regular);
  }
  &.active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
}
.view-spacer {
  flex: 1;
}
.json-toggle {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-primary);
  cursor: pointer;
  &:hover {
    color: var(--el-color-primary-dark-2);
  }
}
.tab-content {
  padding: 16px;
}
.segments-loading {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.segments-error {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.retry-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: var(--el-color-primary);
  cursor: pointer;
}
.readable-hint {
  margin: 0 0 12px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.section-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.messages-box {
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--app-surface);
}
.messages-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 6px 16px;
}
.footer-text {
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.footer-toggle {
  border: none;
  background: none;
  padding: 0;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: color 0.15s ease;
  &:hover {
    color: var(--el-text-color-regular);
  }
}
.no-content {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.parse-warn {
  font-size: 12px;
  color: var(--el-color-warning);
}
.no-response {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 0;
  text-align: center;
  p {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-placeholder);
  }
}
.no-response-icon {
  margin-bottom: 8px;
  color: var(--el-border-color);
}
</style>
