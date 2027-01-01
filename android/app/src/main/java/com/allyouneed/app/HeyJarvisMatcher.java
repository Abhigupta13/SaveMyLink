package com.allyouneed.app;

import java.util.Locale;

/** On-device wake phrase — idle audio never leaves the phone. Mirrors src/lib/heyJarvis.ts. */
final class HeyJarvisMatcher {
    private static final String[] WAKES = { "hey", "hay", "ok", "okay", "oi", "oye" };
    private static final String[] JARVIS = { "jarvis", "jarves", "jarwis", "jarwees", "djarvis" };

    private HeyJarvisMatcher() {}

    static boolean matches(String raw) {
        if (raw == null) return false;
        String folded = fold(raw);
        if (folded.isEmpty()) return false;
        String[] tokens = folded.split(" ");
        if (tokens.length < 2) return false;
        if (!isWake(tokens[0])) return false;
        int until = Math.min(tokens.length, 4);
        for (int i = 1; i < until; i++) {
            if (isJarvis(tokens[i])) return true;
        }
        return false;
    }

    private static String fold(String s) {
        String lower = s.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}\\s]", " ").trim();
        return lower.replaceAll("\\s+", " ");
    }

    private static boolean isWake(String token) {
        for (String w : WAKES) {
            if (token.equals(w)) return true;
        }
        return false;
    }

    private static boolean isJarvis(String token) {
        for (String j : JARVIS) {
            if (token.equals(j) || token.startsWith(j)) return true;
        }
        return false;
    }
}
