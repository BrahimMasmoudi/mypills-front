<template>
  <v-card elevation="0" rounded="xl" class="mypills-card hover-card">
    <div class="d-flex flex-column pa-4">
      <div class="d-flex align-center ga-3">
        <v-avatar
          color="primary"
          variant="tonal"
          rounded="lg"
          size="44"
          class="flex-shrink-0"
        >
          <v-icon icon="mdi-file-pdf-box" size="26"/>
        </v-avatar>

        <div class="overflow-hidden flex-grow-1 min-w-0">
          <v-text-field
            v-if="isEditing"
            v-model="localName"
            density="compact"
            :loading="isLoading"
            variant="plain"
            hide-details
            class="text-subtitle-1 font-weight-bold"
            append-inner-icon="mdi-check"
            @keyup.enter="save"
            @click:append-inner="save"
          />
          <div v-else class="text-subtitle-1 font-weight-bold text-truncate">{{ doc.name }}</div>
          <div class="text-caption text-medium-emphasis tabular-nums">{{ formattedDate }}</div>
        </div>
      </div>
    </div>

    <v-divider class="border-opacity-50"/>

    <v-card-actions class="justify-end px-3 py-2 ga-1">
      <v-btn
        icon="mdi-share-variant-outline"
        variant="text"
        color="primary"
        size="small"
        rounded="lg"
        aria-label="Share"
        @click="$emit('share', doc)"
      />
      <v-btn
        icon="mdi-eye-outline"
        variant="text"
        color="primary"
        size="small"
        rounded="lg"
        aria-label="View"
        @click="$emit('view', doc.fileUrl)"
      />
      <v-btn
        icon="mdi-pencil-outline"
        variant="text"
        color="medium-emphasis"
        size="small"
        rounded="lg"
        aria-label="Rename"
        @click="toggleEdit"
      />
      <v-btn
        icon="mdi-delete-outline"
        variant="text"
        color="error"
        size="small"
        rounded="lg"
        aria-label="Delete"
        @click="$emit('delete', doc)"
      />
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
const props = defineProps<{ doc: any; formattedDate: string }>()
const emit = defineEmits(['view', 'delete', 'rename', 'share'])

const isEditing = ref(false)
const isLoading = ref(false)
const localName = ref(props.doc.name)

const toggleEdit = () => {
  isEditing.value = !isEditing.value
  if (!isEditing.value) localName.value = props.doc.name
}

const save = () => {
  if (!localName.value || localName.value === props.doc.name) {
    isEditing.value = false
    return
  }

  isLoading.value = true
  emit('rename', props.doc, localName.value, () => {
    isLoading.value = false
    isEditing.value = false
  })
}
</script>
<style scoped>
:deep(.v-field__input) {
  padding : 8px 0;
}
</style>