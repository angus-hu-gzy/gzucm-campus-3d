// V2-1：为 layout.json 22 栋建筑补 summary/departments/source/confidence
// 数据严格来自需求方提供的官网核实对应关系，不添加任何未提供内容。
import fs from 'node:fs';
const P = 'public/data/layout.json';
const layout = JSON.parse(fs.readFileSync(P, 'utf8'));
const SRC = 'https://www.gzucm.edu.cn/';

const verified = {
  'b-gongke': { departments: ['医学信息工程学院', '现代教育技术中心'], summary: '医学信息工程学院及现代教育技术中心（信息中心服务网点）所在地，开展生物医学工程、医学信息工程及中医药人工智能等教学科研。' },
  'b-yaoke1': { departments: ['中药学院'], summary: '中药学院核心教学与科研大楼组团，分布有药理、药物化学、药剂学及中药资源等学科科研实验室与教研室。' },
  'b-yaoke2': { departments: ['中药学院'], summary: '中药学院核心教学与科研大楼组团，分布有药理、药物化学、药剂学及中药资源等学科科研实验室与教研室。' },
  'b-yaoke3': { departments: ['中药学院'], summary: '中药学院核心教学与科研大楼组团，分布有药理、药物化学、药剂学及中药资源等学科科研实验室与教研室。' },
  'b-zhenjiu': { departments: ['针灸康复临床医学院', '华南针灸研究中心'], summary: '针灸康复临床医学院与华南针灸研究中心所在地，承担针灸推拿、康复医学教学及专业科研实验。' },
  'b-huli': { departments: ['护理学院'], summary: '护理学院教学与办公综合楼，内设护理技能教学实验示范中心、模拟病区及示教室。' },
  'b-jingli': { departments: ['公共卫生与管理学院'], summary: '公共卫生与管理学院主要教学与办公场所，涵盖公共事业管理、健康服务与管理、国际经济与贸易、应用心理学等专业。' },
  'b-renwen': { departments: ['马克思主义学院', '外国语学院', '医学人文研究院'], summary: '马克思主义学院、外国语学院等教学办公楼，承担全校思政、外语等公共人文课程及报告厅学术活动。' },
  'b-jichu': { departments: ['基础医学院'], summary: '基础医学院主要教学、办公与科研实验楼，承担中西医基础核心课程及实验教学。' },
  'b-jiepo': { departments: ['基础医学院人体解剖学系'], summary: '专用于人体解剖学实验、局部解剖学教学及标本陈列的专业实验楼宇。' },
  'b-yike': { departments: ['科技创新中心'], summary: '校区重要科研综合体，广州中医药大学科技创新中心（大学城校区）及大型仪器共享平台所在区域。' },
  'b-guojixueyuan': { departments: ['国际学院'], summary: '国际学院所在地，负责来华留学生及港澳台学生的招生、培养与日常管理。' },
  'b-dahuitang': { departments: ['学生活动中心', '公共礼堂'], summary: '大学城校区学生活动中心（位于博物馆南侧/后方，含礼堂报告厅与学生活动空间），举办开学与毕业典礼、学术报告及校园文艺社团活动。' },
};
const estimated = {
  'b-xinyao': { departments: ['新药研发'], summary: '承担学校中药与新药开发相关科研工作的专业研究机构。' },
  'b-bangong': { departments: ['行政办公'], summary: '大学城校区综合行政与管理办公楼宇。' },
  'b-jiaoxue': { departments: ['公共教学'], summary: '大学城校区主要公共教学楼之一，承担各学院日常本科与研究生课堂教学。' },
  'b-guoji': { departments: ['国际交流'], summary: '位于国际学院北侧的配套教学与国际交流楼宇。' },
  'b-weiming1': { departments: ['公共教学'], summary: '教学楼群配套教学用房（具体楼栋名称待实地核对）。' },
  'b-weiming2': { departments: ['公共教学'], summary: '教学楼群配套教学用房（具体楼栋名称待实地核对）。' },
  'b-weiming3': { departments: ['公共教学'], summary: '教学楼群配套教学用房（具体楼栋名称待实地核对）。' },
};

// 图书馆/博物馆与 landmarks.json 简介一致
const landmarks = JSON.parse(fs.readFileSync('public/data/landmarks.json', 'utf8'));
const lmById = new Map(landmarks.landmarks.map((l) => [l.id, l]));
const lmMap = { 'b-library': 'library', 'b-museum': 'museum' };

let n = 0;
for (const b of layout.buildings) {
  if (lmMap[b.id]) {
    const lm = lmById.get(lmMap[b.id]);
    b.summary = lm.summary;
    b.departments = lm.tags?.includes('博物馆') ? ['广东中医药博物馆'] : ['图书馆'];
    b.source = lm.source;
    b.confidence = 'verified';
  } else if (verified[b.id]) {
    Object.assign(b, verified[b.id], { source: SRC, confidence: 'verified' });
  } else if (estimated[b.id]) {
    Object.assign(b, estimated[b.id], { source: SRC, confidence: 'estimated' });
  } else {
    throw new Error(`未覆盖建筑: ${b.id}`);
  }
  n++;
}
fs.writeFileSync(P, JSON.stringify(layout, null, 2) + '\n');
console.log(`OK ${n} 栋建筑已补信息（verified ${Object.keys(verified).length + 2} / estimated ${Object.keys(estimated).length}）`);