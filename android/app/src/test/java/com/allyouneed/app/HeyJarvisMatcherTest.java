package com.allyouneed.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HeyJarvisMatcherTest {

    @Test
    public void heyJarvisWakes() {
        assertTrue(HeyJarvisMatcher.matches("Hey Jarvis"));
        assertTrue(HeyJarvisMatcher.matches("hey, jarvis!"));
        assertTrue(HeyJarvisMatcher.matches("ok jarvis"));
        assertTrue(HeyJarvisMatcher.matches("so anyway hey jarvis"));
    }

    @Test
    public void bareJarvisDoesNotWake() {
        assertFalse(HeyJarvisMatcher.matches("jarvis"));
        assertFalse(HeyJarvisMatcher.matches("Jarvis"));
    }

    @Test
    public void unrelatedSpeechDoesNotWake() {
        assertFalse(HeyJarvisMatcher.matches("what time is it"));
        assertFalse(HeyJarvisMatcher.matches(""));
        assertFalse(HeyJarvisMatcher.matches("hello jarvis"));
        assertFalse(HeyJarvisMatcher.matches("the jarvis"));
    }
}