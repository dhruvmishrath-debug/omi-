import React from 'react';
import {Image} from 'react-native';

// Static asset references keep the full set available in the offline bundle.
const icons = {
  newChat: require('./icons/new_chat.png'),
  search: require('./icons/search.png'),
  history: require('./icons/history.png'),
  library: require('./icons/library.png'),
  image: require('./icons/image.png'),
  automation: require('./icons/automation.png'),
  settings: require('./icons/settings.png'),
  sidebar: require('./icons/sidebar.png'),
  folder: require('./icons/folder.png'),
  chevronDown: require('./icons/chevron_down.png'),
  chevronRight: require('./icons/chevron_right.png'),
  chevronLeft: require('./icons/chevron_left.png'),
  more: require('./icons/more.png'),
  chat: require('./icons/chat.png'),
  activity: require('./icons/activity.png'),
  files: require('./icons/files.png'),
  terminal: require('./icons/terminal.png'),
  browser: require('./icons/browser.png'),
  plus: require('./icons/plus.png'),
  arrowUp: require('./icons/arrow_up.png'),
  arrowUpRight: require('./icons/arrow_up_right.png'),
  mic: require('./icons/mic.png'),
  shield: require('./icons/shield.png'),
  code: require('./icons/code.png'),
  plan: require('./icons/plan.png'),
  write: require('./icons/write.png'),
  layers: require('./icons/layers.png'),
  copy: require('./icons/copy.png'),
  check: require('./icons/check.png'),
  close: require('./icons/close.png'),
  sparkles: require('./icons/sparkles.png'),
  profile: require('./icons/profile.png'),
  sun: require('./icons/sun.png'),
  palette: require('./icons/palette.png'),
  keyboard: require('./icons/keyboard.png'),
  bell: require('./icons/bell.png'),
  help: require('./icons/help.png'),
  link: require('./icons/link.png'),
  monitor: require('./icons/monitor.png'),
  archive: require('./icons/archive.png'),
  download: require('./icons/download.png'),
  usage: require('./icons/usage.png'),
  review: require('./icons/review.png'),
  lock: require('./icons/lock.png'),
  mini: require('./icons/mini.png'),
  home: require('./icons/home.png'),
} as const;

export type OmiIconName = keyof typeof icons;

type OmiIconProps = {
  name: OmiIconName;
  size?: number;
  color?: string;
};

export function OmiIcon({name, size = 18, color = '#B8B3AD'}: OmiIconProps) {
  return (
    <Image
      accessible={false}
      source={icons[name]}
      resizeMode="contain"
      tintColor={color}
      style={{width: size, height: size, flexShrink: 0}}
    />
  );
}
