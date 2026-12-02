package com.yulu.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * 只争朝夕 · 安卓壳
 *
 * 联网时加载线上页面：Origin 与免密钥大模型通道匹配，搜索可走大模型。
 * 断网时自动回退到打包在 assets 里的离线版，语录、收藏、历史照常可用（搜索降级为本地匹配）。
 */
public class MainActivity extends Activity {

    private static final String ONLINE = "https://zhengzhaoxi.app.workbuddy.host/?sharecode=G2LILBNXL5";
    private static final String OFFLINE = "file:///android_asset/index.html";

    private WebView web;
    private boolean usedOffline = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage 必须开
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return false; // 所有链接留在 WebView 内
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                // 仅主文档失败时回退，避免某个图标 404 就切到离线版
                if (!usedOffline && req != null && req.isForMainFrame()) {
                    usedOffline = true;
                    view.loadUrl(OFFLINE);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.setBackgroundColor(0xFFF3ECD9);

        setContentView(web, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        web.loadUrl(ONLINE);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
