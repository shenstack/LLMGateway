<script setup lang="ts">
import { computed, ref } from "vue";
import { kbApi } from "../../../../lib/api";
import { filterVisionModels, mergeEmbeddingOptions, useOcrModelOptions } from "./useOcrModelOptions";

const emit = defineEmits<{
  close: [];
  created: [];
}>();

const name = ref("");
const description = ref("");
const embeddingModel = ref("text-embedding-3-small");
const ocrModel = ref("");
// channelModels = 所有启用渠道声明的模型聚合，OCR 与 Embedding 两个下拉共用
const { ocrEnabled, options: channelModels } = useOcrModelOptions();
const embeddingOptions = computed(() => mergeEmbeddingOptions(channelModels.value, embeddingModel.value));
// OCR 下拉排除疑似 embedding 模型（识图请求发给向量模型必然失败）
const visionModelOptions = computed(() => filterVisionModels(channelModels.value));
const creating = ref(false);
const error = ref<string | null>(null);

async function handleCreate() {
  if (!name.value.trim()) {
    error.value = "请输入 RAG 名称";
    return;
  }
  creating.value = true;
  error.value = null;
  try {
    await kbApi.create({
      name: name.value.trim(),
      description: description.value.trim() || undefined,
      embedding_model: embeddingModel.value || undefined,
      ocr_model: ocrModel.value || undefined,
    });
    emit("created");
  } catch (e) {
    error.value = String(e);
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click="emit('close')">
      <div class="panel" role="dialog" aria-modal="true" aria-label="新建 RAG" @click.stop>
        <h3 class="modal-title">新建 RAG</h3>
        <p class="modal-desc">
          新建 RAG 默认向全部已有 API 密钥开放查询。创建后可在“密钥 → 知识库查询权限”中撤销授权；MCP 访问仍需开启此库的 MCP 开关。
        </p>

        <div class="form-body">
          <div class="field">
            <label class="field-label">名称</label>
            <el-input v-model="name" placeholder="例如：项目文档库" />
          </div>

          <div class="field">
            <label class="field-label">描述（可选）</label>
            <el-input v-model="description" type="textarea" :rows="2" placeholder="RAG 用途描述..." />
          </div>

          <div class="field">
            <label class="field-label">Embedding 模型</label>
            <el-select
              :model-value="embeddingModel"
              class="full-select"
              @update:model-value="(v) => (embeddingModel = String(v))"
            >
              <el-option v-for="m in embeddingOptions" :key="m" :label="m" :value="m" />
            </el-select>
            <p class="field-hint">
              默认提供 OpenAI 系模型，已配置渠道声明的模型也会出现在列表中；请确保所选渠道支持 /embeddings 接口（DeepSeek 不提供 Embedding）
            </p>
          </div>

          <div class="field">
            <label class="field-label">OCR 视觉模型（可选）</label>
            <el-select
              :model-value="ocrModel"
              :disabled="!ocrEnabled"
              class="full-select"
              @update:model-value="(v) => (ocrModel = String(v))"
            >
              <el-option label="不启用（默认）" value="" />
              <el-option v-for="m in visionModelOptions" :key="m" :label="m" :value="m" />
            </el-select>
            <p class="field-hint">
              {{ ocrEnabled ? '用于识别扫描版 PDF，需有渠道声明支持该视觉模型；留空则不启用' : '请先在设置中心开启 LLM OCR' }}
            </p>
          </div>

          <div v-if="error" class="error-box">{{ error }}</div>
        </div>

        <div class="modal-footer">
          <el-button @click="emit('close')">取消</el-button>
          <el-button type="primary" :loading="creating" @click="handleCreate">
            {{ creating ? '创建中...' : '创建' }}
          </el-button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.3);
}
.panel {
  width: 100%;
  max-width: 448px;
  border-radius: 16px;
  background: var(--app-surface);
  padding: 24px;
  box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.2);
}
.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.modal-desc {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}
.form-body {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}
.field-hint {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}
.full-select { width: 100%; }
.error-box {
  border-radius: 8px;
  background: var(--el-color-danger-light-9);
  padding: 12px;
  font-size: 14px;
  color: var(--el-color-danger);
}
.modal-footer {
  margin-top: 24px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
