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
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let mounted = true;
    let animation;
    const timeout=setTimeout(()=>{ mounted=false;setVisible(false);animation?.stop(); },1400);
    const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',reduce=>{
      if(reduce){mounted=false;setVisible(false);animation?.stop();}
    });
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!mounted || reduce) return;
      setVisible(true);
      animation = Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 770,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(80),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 230,
          useNativeDriver: true,
        }),
      ]);
      animation.start(({ finished }) => {
        if (finished && mounted) setVisible(false);
      });
    }).catch(()=>{if(mounted)setVisible(false);});
    return () => {
      clearTimeout(timeout);
      motion.remove();
      mounted = false;
      animation?.stop();
    };
  }, [progress, opacity]);
  if (!visible) return null;
  return (
    <Animated.View
      style={[styles.overlay, { opacity }]}
      accessibilityLabel="Welcome to Omi"
      pointerEvents="none" testID="omi-welcome" accessibilityElementsHidden
    >
      {[0,1,2].map(i=><Animated.View key={'ring'+i} style={[styles.halo,{
        opacity:progress.interpolate({inputRange:[0,.28,.85,1],outputRange:[0,.8,.3,0]}),
        transform:[{translateY:-30},{scale:progress.interpolate({inputRange:[0,1],outputRange:[.1,1+i*.43]})}],
      }]}/>)}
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
          opacity: progress.interpolate({inputRange:[0,.24,1],outputRange:[0,1,1]}),
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 0.7, 1],
                outputRange: [0.28, 1.06, 1],
              }),
            },
          ],
        }}
      >
        <Image
          source={require('../../assets/omi-loop.png')}
          style={{ width: 124, height: 124, borderRadius: 31,resizeMode:'contain' }}
        />
        <View style={{flexDirection:'row',marginTop:10}}>
          {['o','m','i'].map((letter,i)=><Animated.Text key={letter} style={[styles.title,{
            opacity:progress.interpolate({inputRange:[.22+i*.1,.49+i*.1],outputRange:[0,1],extrapolate:'clamp'}),
            transform:[{translateY:progress.interpolate({inputRange:[.2+i*.1,.52+i*.1,.67+i*.1],outputRange:[23,-3,0],extrapolate:'clamp'})}],
          }]}>{letter}</Animated.Text>)}
        </View>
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
    backgroundColor:'transparent',
    borderColor:'#EA8B4A',
    borderWidth: 1,
  },
  title: {
    color: '#FFF0E3',
    fontSize: 42,
    fontWeight: '800',
    marginTop: 0,
    letterSpacing: -0.7,
  },
  subtitle: { color: '#FFA36B', fontSize: 15, marginTop: 7 },
});
