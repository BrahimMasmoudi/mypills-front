<template>
  <v-card
    elevation="0"
    rounded="xl"
    class="mypills-card doc-card d-flex flex-column h-100 cursor-pointer"
    @click="!isEditing && $emit('view', doc.fileUrl)"
  >
    <div class="d-flex flex-column pa-4 flex-grow-1">
      <div class="d-flex align-start ga-3">
        <v-avatar
          color="primary"
          variant="tonal"
          rounded="lg"
          size="44"
          class="flex-shrink-0"
        >
          <v-icon icon="mdi-file-pdf-box" size="24" />
        </v-avatar>

        <div class="flex-grow-1 min-w-0">
          <v-text-field
            v-if="isEditing"
            v-model="localName"
            density="compact"
            :loading="isLoading"
            variant="outlined"
            hide-details
            autofocus
            class="text-subtitle-1 font-weight-bold"
            append-inner-icon="mdi-check"
            @click.stop
            @keyup.enter="save"
            @keyup.esc="cancelEdit"
            @click:append-inner="save"
          />
          <div v-else class="text-subtitle-1 font-weight-bold doc-title">
            {{ doc.name }}
          </div>
          <div class="text-caption text-medium-emphasis tabular-nums mt-1">
            {{ formattedDate }}
          </div>
        </div>
      </div>

      <div v-if="showFolderTag && doc.folderName" class="mt-3">
        <v-chip
          size="small"
          color="primary"
          variant="tonal"
          rounded="pill"
          class="font-weight-medium"
        >
          <v-icon start icon="mdi-folder-outline" size="14" />
          {{ doc.folderName }}
        </v-chip>
      </div>
    </div>

    <v-divider class="border-opacity-50" />

    <v-card-actions class="justify-space-between px-3 py-2">
      <v-btn
        color="primary"
        variant="tonal"
        size="small"
        rounded="lg"
        height="36"
        prepend-icon="mdi-eye-outline"
        class="text-none font-weight-semibold px-3 doc-open-btn"
        @click.stop="$emit('view', doc.fileUrl)"
      >
        {{ t('prescriptions.open') }}
      </v-btn>

      <v-menu location="bottom end">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            icon="mdi-dots-vertical"
            variant="text"
            color="medium-emphasis"
            size="small"
            rounded="lg"
            :aria-label="t('meds.actions')"
            @click.stop
          />
        </template>

        <v-list density="compact" rounded="lg">
          <v-list-item
            prepend-icon="mdi-share-variant-outline"
            :title="t('prescriptions.share')"
            @click="$emit('share', doc)"
          />
          <v-list-item
            prepend-icon="mdi-pencil-outline"
            :title="t('prescriptions.rename')"
            @click="startEdit"
          />
          <v-divider class="my-1" />
          <v-list-item
            prepend-icon="mdi-delete-outline"
            :title="t('meds.delete')"
            base-color="error"
            @click="$emit('delete', doc)"
          />
        </v-list>
      </v-menu>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps<{
  doc: any
  formattedDate: string
  showFolderTag?: boolean
}>()

const emit = defineEmits(['view', 'delete', 'rename', 'share'])

const isEditing = ref(false)
const isLoading = ref(false)
const localName = ref(props.doc.name)

const startEdit = () => {
  localName.value = props.doc.name
  isEditing.value = true
}

const cancelEdit = () => {
  localName.value = props.doc.name
  isEditing.value = false
}

const save = () => {
  if (!localName.value.trim() || localName.value === props.doc.name) {
    cancelEdit()
    return
  }

  isLoading.value = true
  emit('rename', props.doc, localName.value.trim(), () => {
    isLoading.value = false
    isEditing.value = false
  })
}
</script>

<style scoped>
.doc-title {
  line-height: 1.3;
  word-break: break-word;
}

.doc-open-btn {
  letter-spacing: 0 !important;
}
</style>
