package com.yulu.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * 只争朝夕 · 安卓壳
 *
 * 联网时加载线上页面：Origin 与免密钥大模型通道匹配，搜索可走大模型。
 * 断网或线上返回 HTTP 错误时，自动回退到打包在 assets 里的离线版。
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
        // 标准 Chrome UA：部分站点会拒绝 WebView 默认 UA，导致 HTTP 错误
        s.setUserAgentString("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 "
                + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
        // 分享链接依赖 Cookie 记住 sharecode，重启后仍要能进
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return false; // 所有链接留在 WebView 内
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest req,
                                            WebResourceResponse resp) {
                // HTTP 4xx/5xx 不会触发 onReceivedError，必须在这里回退
                if (!usedOffline && req != null && req.isForMainFrame()
                        && resp != null && resp.getStatusCode() >= 400) {
                    usedOffline = true;
                    view.loadUrl(OFFLINE);
                }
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
    protected void onPause() {
        if (web != null) {
            CookieManager.getInstance().flush();
        }
        super.onPause();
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
