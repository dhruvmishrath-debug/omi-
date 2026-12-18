import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
  Text,
} from 'react-native';

const embers = Array.from({ length: 20 }, (_, i) => ({
  x: 4 + ((i * 37) % 92),
  y: 12 + ((i * 17) % 50),
  radius: 2 + (i % 4),
  color: i % 3 === 0 ? '#FFD19A' : '#FF8334',
}));

export default function WelcomeAnimation() {
  const progress = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let mounted = true;
    let animation;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!mounted) return;
      animation = Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: reduce ? 0 : 1250,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(reduce ? 250 : 400),
        Animated.timing(opacity, {
          toValue: 0,
          duration: reduce ? 0 : 300,
          useNativeDriver: true,
        }),
      ]);
      animation.start(({ finished }) => {
        if (finished && mounted) setVisible(false);
      });
    });
    return () => {
      mounted = false;
      animation?.stop();
    };
  }, [progress, opacity]);
  if (!visible) return null;
  return (
    <Animated.View
      style={[styles.overlay, { opacity }]}
      accessibilityLabel="Welcome to Omi"
      pointerEvents="auto"
    >
      <View style={styles.halo} />
      {embers.map((ember, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: ember.x + '%',
            top: ember.y + '%',
            width: ember.radius,
            height: ember.radius,
            borderRadius: ember.radius,
            backgroundColor: ember.color,
            opacity: progress.interpolate({
              inputRange: [0, 0.4, 1],
              outputRange: [0, 1, 0.15],
            }),
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [90, -160],
                }),
              },
            ],
          }}
        />
      ))}
      <Animated.View
        style={{
          alignItems: 'center',
          opacity: progress,
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 0.7, 1],
                outputRange: [0.55, 1.08, 1],
              }),
            },
          ],
        }}
      >
        <Image
          source={require('../../assets/omi-mascot.png')}
          style={{ width: 116, height: 152, resizeMode: 'contain' }}
        />
        <Text style={styles.title}>Welcome to Omi</Text>
        <Text style={styles.subtitle}>Your AI companion</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position:'absolute',top:0,right:0,bottom:0,left:0,
    backgroundColor: '#100D10',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    elevation: 100,
  },
  halo: {
    position: 'absolute',
    alignSelf: 'center',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#2C1A14',
    borderColor: '#3B2118',
    borderWidth: 18,
  },
  title: {
    color: '#FFF0E3',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 24,
    letterSpacing: -0.7,
  },
  subtitle: { color: '#FFA36B', fontSize: 15, marginTop: 7 },
});
