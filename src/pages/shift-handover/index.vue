<template>
  <view class="page" />
</template>

<script setup>
import { onLoad } from '@dcloudio/uni-app'

onLoad(() => {
  uni.redirectTo({ url: '/pages/shift-energy/index' })
})
</script>
