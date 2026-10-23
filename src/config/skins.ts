export interface SkinConfig {
  id: string;
  name: string;
  desc: string;
  price: number;
  hairColor: string;
  robeColor: string;
  eyeColor: string;
  bulletColor: string;
}

export const SKINS: Record<string, SkinConfig> = {
  default_pink: {
    id: 'default_pink',
    name: '樱粉见习生',
    desc: '温柔清澈的初出茅庐魔法使少女',
    price: 0,
    hairColor: '#ff79c6',
    robeColor: '#bd93f9',
    eyeColor: '#50fa7b',
    bulletColor: '#ff79c6',
  },
  dark_witch: {
    id: 'dark_witch',
    name: '暗夜幽蝶',
    desc: '沉寂夜色中的冷酷魔女，散发危险气息',
    price: 600, // 经济定稿：200→600（目标 3~5 局/皮肤）
    hairColor: '#6272a4',
    robeColor: '#282a36',
    eyeColor: '#ff5555',
    bulletColor: '#bd93f9',
  },
  azure_valkyrie: {
    id: 'azure_valkyrie',
    name: '苍蓝极光',
    desc: '蕴含极光与寒霜力量的高贵女武神',
    price: 1500, // 经济定稿：500→1500（目标 3~5 局/皮肤）
    hairColor: '#8be9fd',
    robeColor: '#44475a',
    eyeColor: '#50fa7b',
    bulletColor: '#8be9fd',
  },
  violet_mage: {
    id: 'violet_mage',
    name: '星辉魔女',
    desc: '掌管星辰流转的神秘魔女，紫发如瀑',
    price: 800, // 独立角色档（视觉辨识度高于换色、低于双角色全价）
    hairColor: '#c9b6ff',
    robeColor: '#d4a5c9',
    eyeColor: '#b388ff',
    bulletColor: '#c9b6ff',
  },
  frost_saint: {
    id: 'frost_saint',
    name: '霜雪圣女',
    desc: '冰霜与星辰的守护者，银发如雪',
    price: 1200, // 独立角色档
    hairColor: '#c8d8f0',
    robeColor: '#8ab4e8',
    eyeColor: '#64c8f0',
    bulletColor: '#a0d8ff',
  },
};
