import type { PaperMeta, QuestionAnswer, QuestionType, Stage } from './types'

/**
 * 内置「完整试卷」示例：2026 年杭州钱塘（改编）第一学期期末卷 · 数学四年级上册 R。
 * 原卷 6 个大题、31 题、满分 100 分、考试时间 80 分钟。
 * 多小题（1)(2) 等）拆成独立可判分小题，共 45 个小题，题号写在题干开头。
 * 图题/作图题以文字描述图形，作答方式改为文字说明，保留原题型与分值。
 */
export interface FullExamQuestionSeed {
  number: string
  type: QuestionType
  difficulty: number
  knowledge: string
  stem: string
  options?: string[]
  answer: QuestionAnswer
  solution: string
  score: number
}

export interface FullExamSectionSeed {
  title: string
  instruction: string
  score: number
  questions: FullExamQuestionSeed[]
}

export interface FullExamSeed {
  key: string
  title: string
  stage: Stage
  grade: number
  subjectName: string
  duration: number
  totalScore: number
  source: string
  header: NonNullable<PaperMeta['header']>
  sections: FullExamSectionSeed[]
}

export const MATH_G4_FINAL_EXAM_QUESTION_COUNT = 31

export const MATH_G4_FINAL_EXAM: FullExamSeed = {
  key: 'math-g4-final-2026',
  title: '2026 年杭州钱塘（改编）第一学期期末卷（数学四年级上册 R）',
  stage: 'primary',
  grade: 4,
  subjectName: '数学',
  duration: 80,
  totalScore: 100,
  source: '内置示例卷：2026 年杭州钱塘（改编）第一学期期末卷',
  header: {
    title: '2026 年杭州钱塘（改编）第一学期期末卷',
    subtitle: '数学四年级上册 R',
    examDate: '2026 年 1 月考',
    durationText: '考试时间：80 分钟',
    totalScoreText: '满分：100 分',
    infoFields: ['班级', '姓名', '学号'],
    notice: '共 6 个大题、31 题（按小题作答共 45 小题）。图题、作图题请用文字说明作法和答案。'
  },
  sections: [
    {
      title: '一、正确填空',
      instruction: '每题 2 分，共 16 分',
      score: 16,
      questions: [
        {
          number: '1',
          type: 'fill',
          difficulty: 1,
          knowledge: '数与运算',
          stem:
            '游西湖、逛宋城、赏运河、探富春……2025 年国庆中秋假期，杭州各旅游景区共接待游客二千二百六十四万一千六百人次，横线上的数写作（__），实现旅游综合收入约 18600000000 元，省略亿位后面的尾数约是（__）亿。',
          answer: ['22641600', '186'],
          solution:
            '二千二百六十四万一千六百写作 22641600；18600000000 元 = 186 亿，省略亿位后面的尾数约是 186 亿。',
          score: 2
        },
        {
          number: '2',
          type: 'fill',
          difficulty: 1,
          knowledge: '图形与几何',
          stem: '1 个平角 =（__）个直角，1 个周角 =（__）个直角。',
          answer: ['2', '4'],
          solution: '1 个平角 = 180° = 2 个直角；1 个周角 = 360° = 4 个直角。',
          score: 2
        },
        {
          number: '3',
          type: 'fill',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '根据 A×B=396，直接填出得数。\nA×(B÷4)=（__）    (A×12)×(B÷12)=（__）',
          answer: ['99', '396'],
          solution:
            'A×(B÷4)=396÷4=99；一个因数乘 12，另一个因数除以 12，积不变，仍是 396。',
          score: 2
        },
        {
          number: '4',
          type: 'fill',
          difficulty: 1,
          knowledge: '单位与测量',
          stem: '塘塘早上步行上学，速度是 60 米/分，走 20 分钟到达学校。塘塘家到学校的距离是（__）米。',
          answer: ['1200'],
          solution: '60×20=1200（米）。',
          score: 2
        },
        {
          number: '5',
          type: 'fill',
          difficulty: 2,
          knowledge: '数与运算',
          stem:
            '在○里填上“>”“<”或“=”。\n55×4 __ 100    360×20 __ 1000    230×3 __ 900\n18×3 __ 50    49×99 __ 50×100    25×40 __ 250×4',
          answer: ['>', '>', '<', '>', '<', '='],
          solution:
            '55×4=220>100；360×20=7200>1000；230×3=690<900；18×3=54>50；49×99=4851<5000；25×40=1000=250×4。',
          score: 2
        },
        {
          number: '6',
          type: 'fill',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '周六上午，东东看到钟表时间是 9:00，分针和时针形成的较小角是（__）°。东东阅读 30 分钟后，此时分针和时针形成的较小角是（__）角。',
          answer: ['90', '钝'],
          solution:
            '9:00 时，分针指向 12，时针指向 9，较小角是 90°；30 分钟后是 9:30，分针指向 6，时针在 9 和 10 之间，较小角是 105°，是钝角。',
          score: 2
        },
        {
          number: '7',
          type: 'fill',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '图中，线段 AC 与 BD 的位置关系是互相（__）。\n（图：直线 a 与直线 b 互相平行，点 A、B 在直线 a 上，点 C、D 在直线 b 上，AC⊥b，BD⊥b。）',
          answer: ['平行'],
          solution:
            '因为 AC⊥b，BD⊥b，在同一平面内垂直于同一条直线的两条直线互相平行，所以 AC∥BD，即线段 AC 与 BD 互相平行。',
          score: 2
        },
        {
          number: '8',
          type: 'fill',
          difficulty: 3,
          knowledge: '图形与几何',
          stem:
            '如图，把一副三角尺拼在一起，∠1=（__）°，∠2=（__）°。\n（图：一块等腰直角三角尺的斜边与一块 30°-60°-90° 三角尺的较长直角边在同一条直线上；∠1 是两块三角尺斜边相交所成的锐角，∠2 是 60° 三角尺斜边延长线与该直线所成的角。）',
          answer: ['75', '60'],
          solution:
            '等腰直角三角尺的锐角是 45°，30°-60°-90° 三角尺中与直线相邻的锐角是 60°。∠1=180°−45°−60°=75°；∠2 与 60° 角是对顶角，所以 ∠2=60°。',
          score: 2
        }
      ]
    },
    {
      title: '二、慎重选择',
      instruction: '每题 2 分，共 16 分',
      score: 16,
      questions: [
        {
          number: '9',
          type: 'single',
          difficulty: 2,
          knowledge: '数与运算',
          stem:
            '下面数线上，用“四舍五入”法省略万位后面的尾数约是 17 万的是（ ）。\n（数线：15 万到 18 万，每小格表示 1000；A 约在 15.8 万处，B 约在 16.2 万处，C 约在 16.6 万处，D 约在 17.6 万处。）',
          options: ['15.8 万处（点 A）', '16.2 万处（点 B）', '16.6 万处（点 C）', '17.6 万处（点 D）'],
          answer: 2,
          solution:
            '省略万位后面的尾数约是 17 万，原数应在 165000～174999 之间，数线上 C 点约在 16.6 万处，符合要求。',
          score: 2
        },
        {
          number: '10',
          type: 'single',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '如下图所示，有一些长方形、平行四边形、梯形和三角形的纸，将两张纸随意交叉摆放，重叠部分是梯形的是（ ）。\n（图：A 两张长方形纸交叉重叠；B 长方形与平行四边形交叉重叠；C 两张纸交叉重叠；D 两张三角形纸重叠。）',
          options: [
            'A 图：重叠部分是三角形',
            'B 图：重叠部分是平行四边形',
            'C 图：重叠部分是梯形',
            'D 图：重叠部分是三角形'
          ],
          answer: 2,
          solution:
            'A、D 的重叠部分是三角形；B 的重叠部分是平行四边形；C 的重叠部分只有一组对边平行，是梯形。',
          score: 2
        },
        {
          number: '11',
          type: 'single',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '由 8 个千和 8 个十组成的数是（ ）。',
          options: ['800080', '808', '8080', '8800'],
          answer: 2,
          solution: '8 个千是 8000，8 个十是 80，合起来是 8080。',
          score: 2
        },
        {
          number: '12',
          type: 'single',
          difficulty: 1,
          knowledge: '图形与几何',
          stem: '在下面四边形中，（ ）不是轴对称图形。',
          options: ['平行四边形', '长方形', '等腰梯形', '正方形'],
          answer: 0,
          solution: '长方形、等腰梯形、正方形都是轴对称图形；一般的平行四边形不是轴对称图形。',
          score: 2
        },
        {
          number: '13',
          type: 'single',
          difficulty: 2,
          knowledge: '图形与几何',
          stem: '在一个等腰梯形中画一条线段，可以将它分割成两个完全一样的（ ）。',
          options: ['梯形', '平行四边形', '三角形', '正方形'],
          answer: 0,
          solution:
            '沿等腰梯形的对称轴（连接两底中点的线段）剪开，可以得到两个完全一样的梯形。',
          score: 2
        },
        {
          number: '14',
          type: 'single',
          difficulty: 3,
          knowledge: '图形与几何',
          stem:
            '直行标志是交通标志中的一种，表示汽车在行驶中只准直行。右图中的白色箭头内部，小于 180° 的角有（ ）个。\n（图：蓝色圆形标志中有一个向上的白色箭头。）',
          options: ['5', '7', '9', '11'],
          answer: 0,
          solution:
            '白色箭头是凹七边形：箭头顶端 1 个、箭头两翼 2 个、箭杆底部 2 个，共 5 个内角小于 180°；另外 2 个凹进去的内角大于 180°。',
          score: 2
        },
        {
          number: '15',
          type: 'single',
          difficulty: 2,
          knowledge: '统计与概率',
          stem:
            '人正常地眨眼可以消除眼睛的疲劳。如果眨眼次数过少，对眼睛的健康不利。下面是人在各种状态下平均每分钟眨眼的次数统计图。下列说法中正确的是（ ）。\n（图：看书 15 次、写字 18 次、平常 24 次、看电视 12 次、玩手机游戏 10 次；纵轴每格代表 5 次。）',
          options: [
            '图中 1 格代表每分钟眨眼 10 次',
            '玩手机游戏，每分钟眨眼次数最多',
            '平常状态下，每分钟眨眼次数最少',
            '玩手机游戏，对眼睛的健康不利'
          ],
          answer: 3,
          solution:
            '纵轴每格代表 5 次，A 错；玩手机游戏每分钟眨眼 10 次，最少，B 错；平常状态 24 次最多，C 错；玩手机游戏眨眼次数明显减少，对眼睛健康不利，D 正确。',
          score: 2
        },
        {
          number: '16',
          type: 'single',
          difficulty: 2,
          knowledge: '应用题',
          stem:
            '张老师花 48 元买了 2 本笔记本。李老师比张老师多花了 12 元，买了 6 盒铅笔。李老师花了多少元钱？解答这个问题需要用到的信息是（ ）。',
          options: ['48 元、2 本、12 元、6 盒', '48 元、12 元、6 盒', '48 元、12 元', '12 元'],
          answer: 2,
          solution:
            '李老师花的钱 = 张老师花的 48 元 + 多花的 12 元 = 60 元，与买 2 本笔记本、6 盒铅笔无关，需要的信息是 48 元和 12 元。',
          score: 2
        }
      ]
    },
    {
      title: '三、仔细计算',
      instruction: '共 24 分',
      score: 24,
      questions: [
        {
          number: '17(1)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17. 直接写出得数（每题 1 分，共 6 分）。\n17(1) 330×20=',
          answer: '6600',
          solution: '330×20=6600。',
          score: 1
        },
        {
          number: '17(2)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17(2) 140×5=',
          answer: '700',
          solution: '140×5=700。',
          score: 1
        },
        {
          number: '17(3)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17(3) 240−240÷6=',
          answer: '200',
          solution: '先算除法：240÷6=40；再算减法：240−40=200。',
          score: 1
        },
        {
          number: '17(4)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17(4) 62×49≈',
          answer: '3000',
          solution: '把 62 看作 60，49 看作 50，60×50=3000。',
          score: 1
        },
        {
          number: '17(5)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17(5) 601×21≈',
          answer: '12000',
          solution: '把 601 看作 600，21 看作 20，600×20=12000。',
          score: 1
        },
        {
          number: '17(6)',
          type: 'calculation',
          difficulty: 1,
          knowledge: '数与运算',
          stem: '17(6) 310×10=',
          answer: '3100',
          solution: '310×10=3100。',
          score: 1
        },
        {
          number: '18(1)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18. 列竖式计算（每题 3 分，共 18 分）。\n18(1) 245×54=',
          answer: '13230',
          solution: '245×54=245×50+245×4=12250+980=13230。',
          score: 3
        },
        {
          number: '18(2)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18(2) 149×23=',
          answer: '3427',
          solution: '149×23=149×20+149×3=2980+447=3427。',
          score: 3
        },
        {
          number: '18(3)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18(3) 260×57=',
          answer: '14820',
          solution: '260×57=26×57×10=1482×10=14820。',
          score: 3
        },
        {
          number: '18(4)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18(4) 166×51=',
          answer: '8466',
          solution: '166×51=166×50+166=8300+166=8466。',
          score: 3
        },
        {
          number: '18(5)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18(5) 407×38=',
          answer: '15466',
          solution: '407×38=407×40−407×2=16280−814=15466。',
          score: 3
        },
        {
          number: '18(6)',
          type: 'calculation',
          difficulty: 2,
          knowledge: '数与运算',
          stem: '18(6) 272×19=',
          answer: '5168',
          solution: '272×19=272×20−272=5440−272=5168。',
          score: 3
        }
      ]
    },
    {
      title: '四、规范操作',
      instruction: '每题 2 分，共 4 分',
      score: 4,
      questions: [
        {
          number: '19',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '19. 如下图，一只老虎正在追赶一只狐狸，狐狸逃到河中的点 A 处。狐狸想尽快上岸，还不想被老虎抓住。它应选择怎样的路线，请你在图上画一画。\n（图：河的两岸是两条斜线，老虎在上方河岸，点 A 在河中靠近上方河岸处，下方河岸在点 A 的下方。本题无需画图，请用文字写出作法和理由。）',
          answer: {
            reference:
              '过点 A 向远离老虎的一侧河岸（下方河岸）作垂线段，狐狸沿这条垂线段游到对岸。因为垂线段最短，且这样能远离老虎所在的河岸。',
            keywords: ['垂']
          },
          solution:
            '要使路程最短，应过点 A 向对岸作垂线段；垂线段最短，且游向下方河岸可以远离老虎。',
          score: 2
        },
        {
          number: '20',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '20. 在下面方格纸中，再选一个点 D，并依次连接 A、B、C、D 成为一个平行四边形。（每个小正方形边长 1 厘米）\n（图：方格纸为 20 列 × 6 行；点 A 在第 6 列、从上往下第 2 条横格线上，点 B 在第 3 列、从下往上第 2 条横格线上，点 C 在第 9 列、从下往上第 2 条横格线上。本题无需画图，请用文字说明点 D 的位置和画法。）',
          answer: {
            reference:
              '在点 A 右侧第 6 格（第 12 列、与 A 同一条横格线上）取点 D，依次连接 A、B、C、D，得到平行四边形 ABCD。因为 BC=6 格且 BC 在水平格线上，AD 与 BC 平行且相等。',
            keywords: ['6|12|平移|平行']
          },
          solution:
            'BC 在同一水平格线上，长 9−3=6 格。把线段 BC 平移到点 A 所在位置，得到 D 点：A 向右 6 格（第 12 列）处；此时 AD∥BC 且 AD=BC，四边形 ABCD 是平行四边形（答案不唯一）。',
          score: 2
        }
      ]
    },
    {
      title: '五、数学思考',
      instruction: '除标注外，其余每题 2 分，共 20 分',
      score: 20,
      questions: [
        {
          number: '21',
          type: 'fill',
          difficulty: 2,
          knowledge: '数与运算',
          stem:
            '21. 2□4503900≈3 亿，□里最小填（__）；35003400>3□100000，□里最大填（__）。',
          answer: ['5', '4'],
          solution:
            '2□4503900 省略亿位后面的尾数约是 3 亿，千万位上的 □ 应大于或等于 5，最小填 5；35003400>3□100000，即 35003400>30000000+□×1000000+100000，□ 最大填 4（34100000<35003400，35100000>35003400）。',
          score: 2
        },
        {
          number: '22',
          type: 'fill',
          difficulty: 3,
          knowledge: '数与运算',
          stem:
            '22. 小夏关注了一个学习数学的公众号，发现这个公众号的粉丝数及获赞数是按“四舍五入”到万位的方式统计的（如图）。该公众号粉丝数的实际人数最多是（__）人。\n（图：公众号页面显示“82 人 关注，33 万 粉丝，17 万 获赞”。）',
          answer: ['334999'],
          solution:
            '粉丝数按四舍五入到万位后是 33 万，原数最大是 334999 人。',
          score: 2
        },
        {
          number: '23',
          type: 'fill',
          difficulty: 3,
          knowledge: '图形与几何',
          stem:
            '23. 如图将两个长方形重叠，∠1=50°，那么 ∠2=（__）°。\n（图：一个水平放置的长方形与一个倾斜的长方形重叠，∠1 是水平长方形上边与倾斜长方形长边所成的锐角，∠2 是倾斜长方形短边与水平长方形下边所成的锐角。）',
          answer: ['40'],
          solution:
            '倾斜长方形的长边与水平长方形上边成 50° 角，短边与长边垂直，所以短边与水平长方形下边成 90°−50°=40° 角，即 ∠2=40°。',
          score: 2
        },
        {
          number: '24',
          type: 'single',
          difficulty: 3,
          knowledge: '图形与几何',
          stem:
            '24. 如图所示，在正方形格点上有 3 个点①②③，想在这个格子图中再找一个点，与之前的 3 个点连成一个平行四边形，那么第 4 个点的位置不可能出现在（ ）区域。\n（图：方格图共 12 列 6 行；①、②在同一横格线上，①在左、②在右；③在②的右上方一格处；乙在左上方区域，甲在③的右侧区域，丙在左下方区域，丁在右下方区域。）',
          options: ['甲', '乙', '丙', '丁'],
          answer: 3,
          solution:
            '以①②③为三个顶点，第 4 个点分别可能在：①②的下方偏左（丙区域）、①③的上方偏左（乙区域）、②③的右侧上方（甲区域）；丁在右下方，不可能出现。',
          score: 2
        },
        {
          number: '25',
          type: 'single',
          difficulty: 2,
          knowledge: '数与运算',
          stem:
            '25. 如图，三位数乘两位数的竖式中，如果把第一次乘得的积记作 A，第二次乘得的积记作 B，那么比较 A、B 的大小，正确的是（ ）。\n（图：竖式为 a b c × 2 2，第一层积为 A，第二层积为 B。）',
          options: ['A=B', 'A>B', 'A<B', '无法确定'],
          answer: 2,
          solution:
            '第一次乘得的积 A=abc×2（个位上的 2 乘），第二次乘得的积 B=abc×20（十位上的 2 乘），B=10A，所以 A<B。',
          score: 2
        },
        {
          number: '26',
          type: 'single',
          difficulty: 2,
          knowledge: '图形与几何',
          stem:
            '26. 在一张平行四边形纸片上剪一刀，使剪下的两部分都是梯形。下面剪法中，错误的是（ ）。\n（图：A 从上边剪到下边（不与左右两边平行）；B 从下边剪到上边（与左右两边平行）；C 从左边剪到右边（不与上下两边平行）；D 从下边剪到上边（不与左右两边平行）。）',
          options: [
            'A 图：从上边剪到下边（不与左右两边平行）',
            'B 图：从下边剪到上边（与左右两边平行）',
            'C 图：从左边剪到右边（不与上下两边平行）',
            'D 图：从下边剪到上边（不与左右两边平行）'
          ],
          answer: 1,
          solution:
            'B 的剪法与平行四边形的一组对边平行，剪出的两部分都是平行四边形，不是梯形；A、C、D 剪出的两部分都只有一组对边平行，都是梯形。',
          score: 2
        },
        {
          number: '27(1)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '统计与概率',
          stem:
            '27. 杭州是中国著名风景旅游城市，以其秀丽的自然风光和深厚的人文底蕴而闻名。杭州的特色小吃也深受游客喜爱，下面是杭州某店特色小吃日销售情况统计图。（4 分）\n27(1) 当日售出荷花酥的数量比藕粉少 25 盒，请将右边的条形统计图补充完整。\n（图：条形统计图横轴为藕粉、桂花糕、荷花酥、定胜糕；藕粉 50 盒、桂花糕 20 盒、荷花酥未画、定胜糕 60 盒；纵轴每格 10 盒。本题无需画图，请写出荷花酥的盒数及应画的高度。）',
          answer: {
            reference:
              '荷花酥售出 50−25=25（盒），在条形统计图中荷花酥上方画到 25 盒处（在 20 和 30 正中间）。',
            keywords: ['25']
          },
          solution: '50−25=25（盒），所以荷花酥应画 25 盒高（20 和 30 的中间）。',
          score: 2
        },
        {
          number: '27(2)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '统计与概率',
          stem:
            '27(2) 每年元旦都会迎来旅游小高峰，你建议小吃店老板如何进货，请简要说明理由。',
          answer: {
            reference:
              '建议多进定胜糕和藕粉（定胜糕 60 盒最多，藕粉 50 盒其次），少进桂花糕（20 盒最少）；因为销量大的多进、销量少的少进，可以减少积压。',
            keywords: ['定胜糕']
          },
          solution:
            '定胜糕销量最多（60 盒），藕粉其次（50 盒），桂花糕最少（20 盒），所以多进定胜糕和藕粉，少进桂花糕。',
          score: 2
        },
        {
          number: '28',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '应用题',
          stem:
            '28. 张叔叔要进行一个项目汇报，要求在 15 分钟内完成。张叔叔的平均语速是每分钟 215 字，他准备了一份 3000 字的讲稿，可以在规定时间内汇报完成吗？（4 分）',
          answer: {
            reference: '15×215=3225（字），3225>3000，所以能在规定时间内汇报完成。',
            keywords: ['3225']
          },
          solution:
            '先算 15 分钟最多能讲多少字：215×15=3225（字）；3225 字 > 3000 字，所以能完成。',
          score: 4
        }
      ]
    },
    {
      title: '六、问题解决',
      instruction: '共 20 分',
      score: 20,
      questions: [
        {
          number: '29',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '应用题',
          stem:
            '29. 蜂蜜是蜜蜂从开花植物花中采得的花蜜在蜂巢中酿制成的。如果 3 箱蜜蜂一年可以酿 225 千克蜂蜜，王大爷家养了这样的 12 箱蜜蜂，一年可以酿多少千克蜂蜜？（4 分）',
          answer: {
            reference: '225÷3=75（千克），75×12=900（千克）。答：一年可以酿 900 千克蜂蜜。',
            keywords: ['900']
          },
          solution:
            '先求 1 箱蜜蜂一年酿多少千克：225÷3=75（千克）；再求 12 箱：75×12=900（千克）。',
          score: 4
        },
        {
          number: '30(1)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '统计与概率',
          stem:
            '30. 某市 1995—2025 年人均寿命统计图如下：（10 分）\n（图：条形统计图 1995 年男性 71 岁、女性 76 岁；2005 年男性 74 岁、女性 78 岁；2015 年未画；2025 年男性 77 岁、女性 82 岁。）\n30(1) 2015 年男性和女性的平均寿命分别是 75 岁和 80 岁，请把统计图补充完整。（2 分，本题无需画图，请写出 2015 年两条直条应画的高度。）',
          answer: {
            reference:
              '在 2015 年处补画两条直条：男性直条画到 75 岁刻度，女性直条画到 80 岁刻度。',
            keywords: ['75', '80']
          },
          solution:
            '2015 年男性 75 岁、女性 80 岁，分别在 2015 年对应位置画到 75 和 80 的刻度线。',
          score: 2
        },
        {
          number: '30(2)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '统计与概率',
          stem: '30(2) 看了统计图，你有什么发现？请写出两条。（4 分）',
          answer: {
            reference:
              '示例：①该市人均寿命从 1995 年到 2025 年不断提高；②各年份女性的平均寿命都比男性长。',
            keywords: ['寿命|提高|增加|增长|上升|延长|女性|男性']
          },
          solution:
            '从统计图可以看出：人均寿命总体呈上升趋势（1995→2025 不断提高）；同一年份女性平均寿命均高于男性；2025 年男性 77 岁、女性 82 岁，均比 1995 年高。',
          score: 4
        },
        {
          number: '30(3)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '统计与概率',
          stem: '30(3) 你有什么疑问或者想提什么问题？请写出两个。（4 分）',
          answer: {
            reference:
              '示例：①2030 年该市人均寿命可能会达到多少岁？②为什么女性的平均寿命比男性长？',
            keywords: ['多少|什么|为什么|怎么|吗|是否|哪|会不会|能否|能不能']
          },
          solution:
            '提出与统计图相关的合理问题即可，例如“未来人均寿命会继续提高吗？”“为什么女性平均寿命比男性长？”',
          score: 4
        },
        {
          number: '31(1)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '应用题',
          stem:
            '31. 周六，张叔叔计划上午去离家 2400 米的健身房锻炼，下午去体育馆看足球比赛。（6 分）\n31(1) 上午，张叔叔慢跑去健身房。他的速度 160 米/分，慢跑 8 分钟后，大约到哪了？请用“▲”在图上标出来，并说明理由。（3 分）\n（图：一条线段表示从“张叔叔家”到“健身房”的路线，全长 2400 米。本题无需画图，请用文字说明▲的位置和理由。）',
          answer: {
            reference:
              '160×8=1280（米），2400÷2=1200（米），1280 米超过全程的一半，所以在路线中点略靠近健身房的位置标▲（约在全程的 1280/2400 处）。理由：8 分钟跑了 1280 米。',
            keywords: ['1280|一半|中点']
          },
          solution:
            '8 分钟跑的路程：160×8=1280（米）；全程 2400 米，一半是 1200 米，1280>1200，所以▲标在路线中点稍偏向健身房的位置。',
          score: 3
        },
        {
          number: '31(2)',
          type: 'short_answer',
          difficulty: 2,
          knowledge: '应用题',
          stem: '31(2) 张叔叔离健身房还有多远？（3 分）',
          answer: {
            reference: '2400−1280=1120（米）。答：张叔叔离健身房还有 1120 米。',
            keywords: ['1120']
          },
          solution:
            '全程 2400 米减去已跑的 160×8=1280 米，2400−1280=1120（米）。',
          score: 3
        }
      ]
    }
  ]
}

/** 按题序生成 paper.meta 里的大题分组（startSort/endSort 为 1 起的小题序号） */
export function buildFullExamMeta(seed: FullExamSeed = MATH_G4_FINAL_EXAM): PaperMeta {
  let sort = 0
  const sections = seed.sections.map((section) => {
    const startSort = sort + 1
    sort += section.questions.length
    return {
      title: section.title,
      instruction: section.instruction,
      score: section.score,
      startSort,
      endSort: sort
    }
  })
  return {
    header: seed.header,
    sections,
    questionCount: MATH_G4_FINAL_EXAM_QUESTION_COUNT,
    itemCount: sort
  }
}

export function flattenFullExam(seed: FullExamSeed = MATH_G4_FINAL_EXAM): FullExamQuestionSeed[] {
  return seed.sections.flatMap((section) => section.questions)
}
