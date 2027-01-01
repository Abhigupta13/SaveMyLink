package com.allyouneed.app;

import java.util.Locale;

/** On-device wake phrase — idle audio never leaves the phone. Mirrors src/lib/heyJarvis.ts. */
final class HeyJarvisMatcher {
    private HeyJarvisMatcher() {}

    static boolean matches(String raw) {
        if (raw == null) return false;
        String folded = fold(raw);
        if (folded.isEmpty()) return false;
        if (!hasJarvis(folded)) return false;
        if (hasPrefix(folded)) return true;
        if (folded.equals("jarvis") || folded.startsWith("jarvis ")) return false;
        int idx = folded.indexOf("jarvis");
        return idx > 0 && folded.substring(0, idx).trim().length() >= 2;
    }

    private static String fold(String s) {
        String lower = s.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}\\s]", " ").trim();
        return lower.replaceAll("\\s+", " ");
    }

    private static boolean hasJarvis(String folded) {
        if (folded.contains("jarvis")) return true;
        String[] parts = folded.split(" ");
        for (String p : parts) {
            if (p.equals("jarves") || p.equals("jarwis") || p.startsWith("jarvis")) return true;
        }
        return false;
    }

    private static boolean hasPrefix(String folded) {
        String[] parts = folded.split(" ");
        if (parts.length == 0) return false;
        String first = parts[0];
        String[] prefixes = {"hey", "ok", "okay", "he", "hay", "oi", "oye", "sun", "listen"};
        for (String p : prefixes) {
            if (first.equals(p) || first.startsWith(p)) return true;
        }
        return false;
    }
}