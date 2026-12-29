package com.zeinali.chess;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.DhcpInfo;
import android.net.LinkProperties;
import android.net.Network;
import android.net.RouteInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Pure Android SDK / Java offline LAN & Hotspot multiplayer plugin.
 * Zero third-party Gradle dependencies. All socket I/O runs on background threads.
 */
@CapacitorPlugin(name = "LocalLan")
public class LocalLanPlugin extends Plugin {
    private static final String BEACON_APP_ID = "ALZEIN-CHESS";
    private static final int DEFAULT_TCP_PORT = 45678;
    private static final int DEFAULT_UDP_PORT = 45679;
    private static final int CONNECT_TIMEOUT_MS = 4000;
    private static final int PROBE_TIMEOUT_MS = 1200;

    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final ExecutorService writerExecutor = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService beaconScheduler = Executors.newSingleThreadScheduledExecutor();

    private final AtomicBoolean hosting = new AtomicBoolean(false);
    private final AtomicBoolean scanning = new AtomicBoolean(false);

    private volatile ServerSocket serverSocket;
    private volatile Socket activeSocket;
    private volatile BufferedWriter activeWriter;
    private volatile DatagramSocket scannerSocket;
    private volatile ScheduledFuture<?> beaconTask;
    private WifiManager.MulticastLock multicastLock;

    private volatile int hostedPort = DEFAULT_TCP_PORT;
    private volatile String hostedRoomCode = "0000";
    private volatile String hostedName = "Host";

    @PluginMethod
    public void openHotspotSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }
        PackageManager pm = context.getPackageManager();
        Intent[] candidates = new Intent[] {
            new Intent().setComponent(new ComponentName("com.android.settings", "com.android.settings.TetherSettings")),
            new Intent("android.settings.TETHER_SETTINGS"),
            new Intent(Settings.ACTION_WIRELESS_SETTINGS),
            new Intent(Settings.ACTION_WIFI_SETTINGS),
        };

        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (intent.resolveActivity(pm) != null) {
                    context.startActivity(intent);
                    JSObject ret = new JSObject();
                    ret.put("opened", true);
                    call.resolve(ret);
                    return;
                }
            } catch (Exception ignored) {
                // Try next fallback settings screen
            }
        }

        try {
            Intent fallback = new Intent(Settings.ACTION_WIRELESS_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(fallback);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("Unable to open Hotspot settings: " + err.getMessage());
        }
    }

    @PluginMethod
    public void getNetworkInfo(PluginCall call) {
        ioExecutor.execute(() -> {
            JSObject info = readNetworkInfo();
            call.resolve(info);
        });
    }

    @PluginMethod
    public void startHost(PluginCall call) {
        int port = call.getInt("port", DEFAULT_TCP_PORT);
        String roomCode = call.getString("roomCode", "0000");
        String hostName = call.getString("hostName", "Host");

        ioExecutor.execute(() -> {
            stopAllInternal();
            hostedPort = port;
            hostedRoomCode = roomCode != null ? roomCode : "0000";
            hostedName = hostName != null ? hostName : "Host";

            try {
                ServerSocket ss = new ServerSocket();
                ss.setReuseAddress(true);
                ss.bind(new InetSocketAddress(port));
                serverSocket = ss;
                hosting.set(true);

                acquireMulticastLock();
                startBeaconBroadcaster(DEFAULT_UDP_PORT);
                startAcceptLoop(ss);

                JSObject net = readNetworkInfo();
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("port", port);
                res.put("roomCode", hostedRoomCode);
                res.put("localIp", net.getString("localIp", ""));
                res.put("gatewayIp", net.getString("gatewayIp", ""));
                call.resolve(res);
            } catch (Exception err) {
                stopAllInternal();
                emitLanEvent("error", "Failed to start host server: " + err.getMessage());
                call.reject("Failed to start host server: " + err.getMessage());
            }
        });
    }

    @PluginMethod
    public void scanForHosts(PluginCall call) {
        int udpPort = call.getInt("udpPort", DEFAULT_UDP_PORT);
        int tcpPort = call.getInt("tcpPort", DEFAULT_TCP_PORT);
        int timeoutMs = call.getInt("timeoutMs", 6000);

        ioExecutor.execute(() -> {
            stopScannerOnly();
            scanning.set(true);
            acquireMulticastLock();

            Set<String> seenKeys = new HashSet<>();
            JSObject net = readNetworkInfo();
            String localIp = net.getString("localIp", "");
            String gatewayIp = net.getString("gatewayIp", "");

            // 1. Simultaneously probe gateway IP (and common Android Hotspot IP) via TCP
            List<String> probeIps = new ArrayList<>();
            if (gatewayIp != null && !gatewayIp.isEmpty() && !gatewayIp.equals(localIp)) {
                probeIps.add(gatewayIp);
            }
            if (!"192.168.43.1".equals(localIp) && !probeIps.contains("192.168.43.1")) {
                probeIps.add("192.168.43.1");
            }

            for (String targetIp : probeIps) {
                ioExecutor.execute(() -> probeHostTcp(targetIp, tcpPort, seenKeys));
            }

            // 2. Listen for UDP discovery beacons on udpPort
            long deadline = System.currentTimeMillis() + Math.max(1500, timeoutMs);
            DatagramSocket ds = null;
            try {
                ds = new DatagramSocket(null);
                ds.setReuseAddress(true);
                ds.setBroadcast(true);
                ds.bind(new InetSocketAddress(udpPort));
                ds.setSoTimeout(500);
                scannerSocket = ds;

                byte[] buffer = new byte[2048];
                while (scanning.get() && System.currentTimeMillis() < deadline) {
                    try {
                        DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                        ds.receive(packet);
                        String jsonStr = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8).trim();
                        JSONObject json = new JSONObject(jsonStr);
                        if (!BEACON_APP_ID.equals(json.optString("app"))) continue;

                        String ip = json.optString("ip", "");
                        if (ip.isEmpty() || "0.0.0.0".equals(ip)) {
                            InetAddress srcAddr = packet.getAddress();
                            if (srcAddr != null) ip = srcAddr.getHostAddress();
                        }
                        if (ip == null || ip.isEmpty() || ip.equals(localIp)) continue;

                        int port = json.optInt("port", tcpPort);
                        String roomCode = json.optString("roomCode", "");
                        String hostName = json.optString("hostName", "Host");

                        emitHostFoundOnce(seenKeys, ip, port, roomCode, hostName, "udp");
                    } catch (SocketTimeoutException ignored) {
                        // Continue until deadline or cancelled
                    } catch (Exception ignored) {
                        if (!scanning.get()) break;
                    }
                }
            } catch (Exception ignored) {
                // UDP may be unavailable on restricted OEMs; TCP gateway probe still ran
            } finally {
                if (ds != null && !ds.isClosed()) {
                    ds.close();
                }
                if (scannerSocket == ds) {
                    scannerSocket = null;
                }
                scanning.set(false);
                releaseMulticastLock();
            }

            JSObject res = new JSObject();
            res.put("done", true);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void connectToHost(PluginCall call) {
        String host = call.getString("host", "");
        int port = call.getInt("port", DEFAULT_TCP_PORT);

        if (host == null || host.trim().isEmpty()) {
            call.reject("Host IP is required");
            return;
        }

        String trimmedHost = host.trim();
        ioExecutor.execute(() -> {
            stopAllInternal();
            Socket socket = new Socket();
            try {
                socket.setTcpNoDelay(true);
                socket.connect(new InetSocketAddress(trimmedHost, port), CONNECT_TIMEOUT_MS);
                BufferedWriter writer = new BufferedWriter(
                    new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8)
                );
                activeSocket = socket;
                activeWriter = writer;

                JSObject connected = new JSObject();
                connected.put("type", "connected");
                connected.put("host", trimmedHost);
                connected.put("port", port);
                notifyListeners("lanEvent", connected);

                startClientReader(socket);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("host", trimmedHost);
                res.put("port", port);
                call.resolve(res);
            } catch (Exception err) {
                safeClose(socket);
                emitLanEvent("error", "Connection failed: " + err.getMessage());
                call.reject("Connection failed: " + err.getMessage());
            }
        });
    }

    @PluginMethod
    public void sendMessage(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("Missing message data");
            return;
        }

        writerExecutor.execute(() -> {
            BufferedWriter writer = activeWriter;
            Socket socket = activeSocket;
            if (writer == null || socket == null || socket.isClosed()) {
                call.reject("Not connected");
                return;
            }
            try {
                writer.write(data);
                writer.write('\n');
                writer.flush();
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (IOException err) {
                handleDisconnect(socket, "Write failed: " + err.getMessage());
                call.reject("Send failed: " + err.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopAll(PluginCall call) {
        ioExecutor.execute(() -> {
            stopAllInternal();
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        });
    }

    @Override
    protected void handleOnDestroy() {
        stopAllInternal();
        beaconScheduler.shutdownNow();
        writerExecutor.shutdownNow();
        ioExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void startAcceptLoop(ServerSocket ss) {
        ioExecutor.execute(() -> {
            while (hosting.get() && !ss.isClosed()) {
                Socket incoming = null;
                try {
                    incoming = ss.accept();
                    incoming.setTcpNoDelay(true);
                    final Socket socket = incoming;
                    ioExecutor.execute(() -> handleIncomingHostSocket(socket));
                } catch (IOException err) {
                    safeClose(incoming);
                    if (!hosting.get() || ss.isClosed()) {
                        break;
                    }
                }
            }
        });
    }

    private void handleIncomingHostSocket(Socket socket) {
        try {
            socket.setSoTimeout(4000);
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
            );
            BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8)
            );

            String firstLine = reader.readLine();
            if (firstLine == null || firstLine.trim().isEmpty()) {
                safeClose(socket);
                return;
            }

            // Lightweight TCP discovery probe handshake (never occupies the active game slot)
            try {
                JSONObject peek = new JSONObject(firstLine);
                if ("probe".equals(peek.optString("type"))) {
                    JSONObject ack = new JSONObject();
                    ack.put("type", "probe_ack");
                    ack.put("app", BEACON_APP_ID);
                    ack.put("port", hostedPort);
                    ack.put("roomCode", hostedRoomCode);
                    ack.put("hostName", hostedName);
                    writer.write(ack.toString());
                    writer.write('\n');
                    writer.flush();
                    safeClose(socket);
                    return;
                }
            } catch (Exception ignored) {
                // Non-probe JSON proceeds to normal client handling
            }

            // Allow only one active game client at a time
            if (activeSocket != null && !activeSocket.isClosed()) {
                try {
                    JSONObject reject = new JSONObject();
                    reject.put("type", "reject");
                    reject.put("reason", "room_full");
                    writer.write(reject.toString());
                    writer.write('\n');
                    writer.flush();
                } catch (Exception ignored) {
                    // Ignore write error while rejecting extra client
                }
                safeClose(socket);
                return;
            }

            socket.setSoTimeout(0);
            activeSocket = socket;
            activeWriter = writer;

            JSObject connected = new JSObject();
            connected.put("type", "clientConnected");
            InetAddress remote = socket.getInetAddress();
            connected.put("host", remote != null ? remote.getHostAddress() : "");
            notifyListeners("lanEvent", connected);

            // Forward the first line (usually `hello`) to JS protocol layer
            JSObject firstMsg = new JSObject();
            firstMsg.put("type", "message");
            firstMsg.put("data", firstLine);
            notifyListeners("lanEvent", firstMsg);

            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.isEmpty()) {
                    JSObject msg = new JSObject();
                    msg.put("type", "message");
                    msg.put("data", line);
                    notifyListeners("lanEvent", msg);
                }
            }
            handleDisconnect(socket, "Peer closed connection");
        } catch (IOException err) {
            handleDisconnect(socket, err.getMessage());
        }
    }

    private void startClientReader(Socket socket) {
        ioExecutor.execute(() -> {
            try {
                BufferedReader reader = new BufferedReader(
                    new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
                );
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.isEmpty()) {
                        JSObject msg = new JSObject();
                        msg.put("type", "message");
                        msg.put("data", line);
                        notifyListeners("lanEvent", msg);
                    }
                }
                handleDisconnect(socket, "Host closed connection");
            } catch (IOException err) {
                handleDisconnect(socket, err.getMessage());
            }
        });
    }

    private void handleDisconnect(Socket socket, String reason) {
        boolean wasActive = false;
        synchronized (this) {
            if (activeSocket == socket) {
                activeSocket = null;
                activeWriter = null;
                wasActive = true;
            }
        }
        safeClose(socket);
        if (wasActive) {
            JSObject evt = new JSObject();
            evt.put("type", "disconnected");
            evt.put("reason", reason != null ? reason : "disconnected");
            notifyListeners("lanEvent", evt);
        }
    }

    private void probeHostTcp(String targetIp, int tcpPort, Set<String> seenKeys) {
        if (!scanning.get()) return;
        Socket probe = new Socket();
        try {
            probe.setTcpNoDelay(true);
            probe.setSoTimeout(PROBE_TIMEOUT_MS);
            probe.connect(new InetSocketAddress(targetIp, tcpPort), PROBE_TIMEOUT_MS);

            BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(probe.getOutputStream(), StandardCharsets.UTF_8)
            );
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(probe.getInputStream(), StandardCharsets.UTF_8)
            );

            JSONObject req = new JSONObject();
            req.put("type", "probe");
            req.put("app", BEACON_APP_ID);
            writer.write(req.toString());
            writer.write('\n');
            writer.flush();

            String reply = reader.readLine();
            if (reply != null) {
                JSONObject json = new JSONObject(reply);
                if ("probe_ack".equals(json.optString("type")) && BEACON_APP_ID.equals(json.optString("app"))) {
                    emitHostFoundOnce(
                        seenKeys,
                        targetIp,
                        json.optInt("port", tcpPort),
                        json.optString("roomCode", ""),
                        json.optString("hostName", "Host"),
                        "gateway"
                    );
                }
            }
        } catch (Exception ignored) {
            // Host not listening on this IP
        } finally {
            safeClose(probe);
        }
    }

    private void emitHostFoundOnce(
        Set<String> seenKeys,
        String ip,
        int port,
        String roomCode,
        String hostName,
        String source
    ) {
        String key = ip + ":" + port;
        boolean isNew;
        synchronized (seenKeys) {
            isNew = seenKeys.add(key);
        }
        if (!isNew) return;

        JSObject found = new JSObject();
        found.put("ip", ip);
        found.put("port", port);
        found.put("roomCode", roomCode);
        found.put("hostName", hostName);
        found.put("source", source);
        notifyListeners("hostFound", found);
    }

    private void startBeaconBroadcaster(int udpPort) {
        if (beaconTask != null) {
            beaconTask.cancel(true);
            beaconTask = null;
        }
        beaconTask = beaconScheduler.scheduleAtFixedRate(() -> {
            if (!hosting.get()) return;
            DatagramSocket ds = null;
            try {
                ds = new DatagramSocket();
                ds.setBroadcast(true);

                JSObject net = readNetworkInfo();
                String localIp = net.getString("localIp", "");

                JSONObject payload = new JSONObject();
                payload.put("app", BEACON_APP_ID);
                payload.put("roomCode", hostedRoomCode);
                payload.put("hostName", hostedName);
                payload.put("port", hostedPort);
                payload.put("ip", localIp);
                byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);

                List<InetAddress> targets = getBroadcastAddresses();
                try {
                    targets.add(InetAddress.getByName("255.255.255.255"));
                } catch (Exception ignored) {
                    // Ignore
                }

                for (InetAddress target : targets) {
                    try {
                        DatagramPacket packet = new DatagramPacket(bytes, bytes.length, target, udpPort);
                        ds.send(packet);
                    } catch (Exception ignored) {
                        // Some OEMs block broadcast packets; gateway TCP probe handles discovery
                    }
                }
            } catch (Exception ignored) {
                // Silent ignore on beacon errors
            } finally {
                if (ds != null && !ds.isClosed()) {
                    ds.close();
                }
            }
        }, 0, 1000, TimeUnit.MILLISECONDS);
    }

    private List<InetAddress> getBroadcastAddresses() {
        List<InetAddress> list = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (nif.isLoopback() || !nif.isUp()) continue;
                for (InterfaceAddress addr : nif.getInterfaceAddresses()) {
                    InetAddress bcast = addr.getBroadcast();
                    if (bcast != null) {
                        list.add(bcast);
                    }
                }
            }
        } catch (Exception ignored) {
            // Ignore interface enumeration failures
        }
        return list;
    }

    private JSObject readNetworkInfo() {
        String preferredIp = "";
        String fallbackIp = "";

        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (nif.isLoopback() || !nif.isUp()) continue;
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String host = addr.getHostAddress();
                        if (host == null) continue;
                        if (host.startsWith("192.168.")) {
                            if (host.contains(".43.") || preferredIp.isEmpty()) {
                                preferredIp = host;
                            }
                        } else if (host.startsWith("10.") && preferredIp.isEmpty()) {
                            preferredIp = host;
                        } else if (fallbackIp.isEmpty()) {
                            fallbackIp = host;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Ignore
        }

        String localIp = !preferredIp.isEmpty() ? preferredIp : fallbackIp;
        String gatewayIp = readGatewayIp();
        boolean isWifiOrHotspot = !localIp.isEmpty() || !gatewayIp.isEmpty();

        JSObject ret = new JSObject();
        ret.put("localIp", localIp);
        ret.put("gatewayIp", gatewayIp);
        ret.put("isWifiOrHotspot", isWifiOrHotspot);
        return ret;
    }

    @SuppressWarnings("deprecation")
    private String readGatewayIp() {
        Context context = getContext();
        if (context == null) return "";

        // 1. Preferred modern API: ConnectivityManager.getLinkProperties() (API 23+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    Network active = cm.getActiveNetwork();
                    if (active != null) {
                        LinkProperties lp = cm.getLinkProperties(active);
                        if (lp != null) {
                            for (RouteInfo route : lp.getRoutes()) {
                                if (route.isDefaultRoute() && route.getGateway() instanceof Inet4Address) {
                                    String gw = route.getGateway().getHostAddress();
                                    if (gw != null && !"0.0.0.0".equals(gw)) {
                                        return gw;
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
                // Fall back to DhcpInfo
            }
        }

        // 2. Fallback: WifiManager.getDhcpInfo().gateway
        try {
            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                DhcpInfo dhcp = wm.getDhcpInfo();
                if (dhcp != null && dhcp.gateway != 0) {
                    return intToIpv4(dhcp.gateway);
                }
            }
        } catch (Exception ignored) {
            // Ignore
        }

        return "";
    }

    private String intToIpv4(int ip) {
        return (ip & 0xff) + "." + ((ip >> 8) & 0xff) + "." + ((ip >> 16) & 0xff) + "." + ((ip >> 24) & 0xff);
    }

    private void acquireMulticastLock() {
        try {
            Context context = getContext();
            if (context == null) return;
            if (multicastLock == null) {
                WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    multicastLock = wm.createMulticastLock("alzein_chess_lan");
                    multicastLock.setReferenceCounted(false);
                }
            }
            if (multicastLock != null && !multicastLock.isHeld()) {
                multicastLock.acquire();
            }
        } catch (Exception ignored) {
            // Ignore lock failures
        }
    }

    private void releaseMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) {
                multicastLock.release();
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private void stopScannerOnly() {
        scanning.set(false);
        DatagramSocket ds = scannerSocket;
        scannerSocket = null;
        if (ds != null && !ds.isClosed()) {
            ds.close();
        }
    }

    private void stopAllInternal() {
        hosting.set(false);
        stopScannerOnly();

        if (beaconTask != null) {
            beaconTask.cancel(true);
            beaconTask = null;
        }

        ServerSocket ss = serverSocket;
        serverSocket = null;
        if (ss != null) {
            try {
                ss.close();
            } catch (IOException ignored) {
                // Ignore
            }
        }

        Socket sock;
        synchronized (this) {
            sock = activeSocket;
            activeSocket = null;
            activeWriter = null;
        }
        safeClose(sock);
        releaseMulticastLock();
    }

    private void emitLanEvent(String type, String message) {
        JSObject evt = new JSObject();
        evt.put("type", type);
        evt.put("message", message != null ? message : "");
        notifyListeners("lanEvent", evt);
    }

    private void safeClose(Socket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {
                // Ignore
            }
        }
    }
}
