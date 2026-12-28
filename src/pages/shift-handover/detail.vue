<template>
  <view class="page" />
</template>

<script setup>
import { onLoad } from '@dcloudio/uni-app'

onLoad((query) => {
  uni.redirectTo({ url: `/pages/shift-energy/detail?id=${query.id || ''}` })
})
</script>
