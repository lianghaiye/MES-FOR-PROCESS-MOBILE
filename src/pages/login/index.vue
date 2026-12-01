<template>
  <view class="login-page">
    <view class="brand">
      <view class="brand-text">
        <text class="logo">工业互联</text>
        <text class="sub">流程型制造执行 · 批次指令</text>
      </view>
    </view>
    <view class="form-card">
      <view class="field">
        <text class="label">账号</text>
        <input v-model="username" class="input" placeholder="请输入账号" />
      </view>
      <view class="field">
        <text class="label">密码</text>
        <input v-model="password" class="input" password placeholder="请输入密码" />
      </view>
      <button class="btn-primary" @tap="handleLogin">登录</button>
      <text class="tip">{{ accountTip }}</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { DEMO_ACCOUNT_TIP, login } from '@/utils/auth'

const username = ref('admin')
const password = ref('')
const redirectUrl = ref('')
const accountTip = DEMO_ACCOUNT_TIP

onLoad((query) => {
  if (query.redirect) {
    try {
      redirectUrl.value = decodeURIComponent(query.redirect)
    } catch {
      redirectUrl.value = query.redirect
    }
  }
})

function handleLogin() {
  const result = login(username.value, password.value)
  if (!result.ok) {
    uni.showToast({ title: result.message, icon: 'none' })
    return
  }
  if (redirectUrl.value && redirectUrl.value.startsWith('/')) {
    uni.redirectTo({
      url: redirectUrl.value,
      fail: () => {
        uni.reLaunch({ url: redirectUrl.value })
      },
    })
    return
  }
  uni.switchTab({ url: '/pages/workbench/index' })
}
</script>

<style lang="scss" scoped>
.login-page {
  min-height: 100vh;
  background: linear-gradient(160deg, #4e8a82 0%, #307068 45%, #f0f2f5 45%);
  padding: 100rpx 40rpx 48rpx;
}

.brand {
  margin-bottom: 40rpx;
}

.brand-text {
  padding-top: 48rpx;
}

.logo {
  display: block;
  font-size: 56rpx;
  font-weight: 700;
  color: #fff;
}

.sub {
  display: block;
  margin-top: 12rpx;
  font-size: 28rpx;
  color: rgba(255, 255, 255, 0.85);
}

.form-card {
  background: $bg-card;
  border-radius: 24rpx;
  padding: 48rpx 40rpx;
  box-shadow: 0 8rpx 32rpx rgba(0, 0, 0, 0.08);
}

.field {
  margin-bottom: 32rpx;
}

.label {
  display: block;
  font-size: 26rpx;
  color: $text-secondary;
  margin-bottom: 12rpx;
}

.input {
  height: 88rpx;
  padding: 0 24rpx;
  background: #f5f5f5;
  border-radius: 12rpx;
  font-size: 30rpx;
}

.btn-primary {
  margin-top: 16rpx;
  height: 88rpx;
  line-height: 88rpx;
  background: $primary;
  color: #fff;
  font-size: 32rpx;
  border-radius: 12rpx;
  border: none;
}

.tip {
  display: block;
  margin-top: 24rpx;
  text-align: left;
  font-size: 22rpx;
  line-height: 1.6;
  color: $text-secondary;
}
</style>
