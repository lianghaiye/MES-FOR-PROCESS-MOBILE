<template>
  <view class="page" />
</template>

<script setup>
import { onLoad } from '@dcloudio/uni-app'

onLoad((query) => {
  const q = query.id ? `?id=${query.id}` : ''
  uni.redirectTo({ url: `/pages/shift-energy/form${q}` })
})
</script>
