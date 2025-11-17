import * as PIXI from 'pixi.js';
import { Live2DModel } from 'pixi-live2d-display/cubism4';
import { Ticker, TickerPlugin } from '@pixi/ticker';
import { extensions } from '@pixi/extensions';
import { Application } from '@pixi/app';

// ========== 动作模板定义 ==========
// 根据 haru 模型的实际参数调整
const MotionTemplates = {
    nod: {
        name: 'nod',
        duration: 1.0,
        parameters: {
            ParamAngleY: [  // 点头用Y轴
                { time: 0.0, value: 0 },
                { time: 0.25, value: 10 },   // 向前点
                { time: 0.5, value: -8 },    // 向后
                { time: 0.75, value: 5 },    // 再向前
                { time: 1.0, value: 0 },
            ],
        },
    },
    shake: {
        name: 'shake',
        duration: 1.2,
        parameters: {
            ParamAngleZ: [  // 摇头用Z轴（左右倾斜）
                { time: 0.0, value: 0 },
                { time: 0.3, value: -15 },   // 向左
                { time: 0.6, value: 15 },    // 向右
                { time: 0.9, value: -10 },   // 再向左
                { time: 1.2, value: 0 },
            ],
        },
    },
    wave: {
        name: 'wave',
        duration: 2.5,
        parameters: {
            ParamArmRA: [  // 右臂 A（大臂）
                { time: 0.0, value: -1 },
                { time: 0.3, value: 3 },     // 抬起
                { time: 0.6, value: 0 },
                { time: 0.9, value: 3 },
                { time: 1.2, value: 0 },
                { time: 1.5, value: 3 },
                { time: 1.8, value: 0 },
                { time: 2.5, value: -1 },
            ],
            ParamArmRB: [  // 右臂 B（小臂）更自然的挥动
                { time: 0.0, value: 0 },
                { time: 0.3, value: 8 },     // 弯曲
                { time: 0.6, value: 3 },
                { time: 0.9, value: 8 },
                { time: 1.2, value: 3 },
                { time: 1.5, value: 8 },
                { time: 1.8, value: 3 },
                { time: 2.5, value: 0 },
            ],
            ParamHandAngleR: [  // 右手腕角度让挥手更灵动
                { time: 0.0, value: 0 },
                { time: 0.3, value: 0.5 },
                { time: 0.6, value: -0.3 },
                { time: 0.9, value: 0.5 },
                { time: 1.2, value: -0.3 },
                { time: 1.5, value: 0.5 },
                { time: 1.8, value: -0.3 },
                { time: 2.5, value: 0 },
            ],
            ParamBodyAngleZ: [  // 身体配合轻微摇摆
                { time: 0.0, value: 0 },
                { time: 0.6, value: 3 },
                { time: 1.2, value: -3 },
                { time: 1.8, value: 3 },
                { time: 2.5, value: 0 },
            ],
        },
    },
    blink: {
        name: 'blink',
        duration: 0.3,
        parameters: {
            ParamEyeLOpen: [  // ✅ 左眼开合
                { time: 0.0, value: 1 },
                { time: 0.1, value: 0 },    // 闭眼
                { time: 0.2, value: 1 },    // 睁眼
                { time: 0.3, value: 1 },
            ],
            ParamEyeROpen: [  // ✅ 右眼开合
                { time: 0.0, value: 1 },
                { time: 0.1, value: 0 },
                { time: 0.2, value: 1 },
                { time: 0.3, value: 1 },
            ],
        },
    },
    smile: {
        name: 'smile',
        duration: 1.5,
        parameters: {
            ParamMouthForm: [  // ✅ 嘴部微笑
                { time: 0.0, value: 0 },
                { time: 0.5, value: 1 },
                { time: 1.5, value: 1 },
            ],
            ParamEyeLSmile: [  // ✅ 左眼微笑（专用参数）
                { time: 0.0, value: 0 },
                { time: 0.5, value: 1 },
                { time: 1.5, value: 1 },
            ],
            ParamEyeRSmile: [  // ✅ 右眼微笑（专用参数）
                { time: 0.0, value: 0 },
                { time: 0.5, value: 1 },
                { time: 1.5, value: 1 },
            ],
        },
    },
};

// ========== 全局变量 ==========
let app;
let model;
let coreModel;
let currentAnimation = null;
let autoBlink = false;
let blinkInterval = null;

// ========== 初始化 ==========
async function init() {
    try {
        const canvas = document.getElementById('live2d-canvas');
        app = new Application({
            view: canvas,
            width: 600,
            height: 800,
            backgroundColor: 0x000000,
            backgroundAlpha: 0,
            antialias: true,
            autoStart: false, // 禁用自动渲染
        });

        Live2DModel.registerTicker(Ticker);
        extensions.add(TickerPlugin);

        // 渲染一次空场景，确保 WebGL 上下文完全初始化
        app.renderer.render(app.stage);
        console.log('WebGL 渲染器已初始化');

        // 临时停止渲染循环
        app.ticker.stop();

        await loadModel();

        // 添加错误处理包装器（忽略首次渲染错误）
        let firstRenderError = true;
        const originalRender = app.renderer.render.bind(app.renderer);
        app.renderer.render = function(...args) {
            try {
                return originalRender(...args);
            } catch (error) {
                if (firstRenderError) {
                    console.warn('首次渲染错误（已忽略）:', error.message);
                    firstRenderError = false;
                    // 尝试重新初始化模型的渲染状态
                    if (model && model.internalModel) {
                        setTimeout(() => {
                            try {
                                if (model.internalModel.updateWebGLContext) {
                                    model.internalModel.updateWebGLContext(app.renderer.gl, 0);
                                }
                            } catch (e) {
                                // 忽略
                            }
                        }, 100);
                    }
                } else {
                    console.error('渲染错误:', error);
                }
            }
        };

        // 重新启动渲染循环
        app.ticker.start();

        canvas.style.display = 'block';
        document.getElementById('loading').style.display = 'none';
        document.getElementById('status').style.display = 'block';

        setupSliders();
        console.log('✅ 初始化完成！');
    } catch (error) {
        console.error('❌ 初始化失败:', error);
        document.getElementById('loading').innerHTML = `
            <div style="color: #ff6b6b; text-align: center;">
                <h3>加载失败</h3>
                <p>${error.message}</p>
            </div>
        `;
    }
}

// ========== 加载模型 ==========
async function loadModel() {
    try {
        // 切换回 haru 模型测试参数获取
        model = await Live2DModel.from('/haru/haru_greeter_t05.model3.json', {
            autoHitTest: false,
            autoFocus: false
        });

        // 设置位置和大小（在添加到舞台之前）
        model.x = app.screen.width / 2;
        model.y = app.screen.height / 2 + 50;
        model.anchor.set(0.5, 0.5);

        const scale = Math.min(
            (app.screen.width * 0.7) / model.width,
            (app.screen.height * 0.7) / model.height
        );
        model.scale.set(scale);

        // 获取 coreModel
        coreModel = model.internalModel?.coreModel;
        
        if (!coreModel) {
            throw new Error('无法获取 coreModel');
        }

        console.log('✅ 模型加载成功！');
        
        // 🔍 深度探测整个对象结构
        console.log('\n🔬 ========== 深度探测 coreModel ==========');
        console.log('typeof coreModel:', typeof coreModel);
        console.log('coreModel:', coreModel);
        console.log('constructor:', coreModel?.constructor?.name);
        
        // 列出所有属性和方法
        console.log('\n📋 所有属性:');
        for (let key in coreModel) {
            console.log(`  - ${key}:`, typeof coreModel[key]);
        }
        
        console.log('\n📋 原型方法:');
        const proto = Object.getPrototypeOf(coreModel);
        const methods = Object.getOwnPropertyNames(proto);
        console.log('  方法列表:', methods);
        
        // 尝试多种 API
        const paramCount = coreModel.getParameterCount?.() || 0;
        console.log('\n📊 参数数量:', paramCount);
        
        // 探测如何获取参数ID
        console.log('\n🔍 探测参数获取方式:');
        console.log('getParameterIds:', typeof coreModel.getParameterIds);
        
        if (coreModel.getParameterIds) {
            const ids = coreModel.getParameterIds();
            console.log('getParameterIds() 返回:', ids);
            console.log('类型:', typeof ids);
            console.log('是数组?', Array.isArray(ids));
            console.log('长度:', ids?.length);
            if (ids) {
                console.log('第0个元素:', ids[0]);
                console.log('可以用下标访问?', ids[0] !== undefined);
            }
        }
        
        console.log('\nparameters 属性:', coreModel.parameters);
        console.log('_parameters 属性:', coreModel._parameters);
        
        // 尝试直接访问 C++ core
        console.log('\n🔍 探测底层 Core 对象:');
        console.log('_core:', coreModel._core);
        console.log('core:', coreModel.core);
        console.log('model:', coreModel.model);
        
        // 如果有 _core，尝试访问它的方法
        if (coreModel._core) {
            console.log('\n🎯 找到 _core!');
            console.log('_core 类型:', typeof coreModel._core);
            console.log('_core.getParameterCount:', typeof coreModel._core.getParameterCount);
            console.log('_core.getParameterId:', typeof coreModel._core.getParameterId);
            
            // 尝试获取第一个参数的ID
            if (typeof coreModel._core.getParameterId === 'function') {
                console.log('尝试 _core.getParameterId(0):', coreModel._core.getParameterId(0));
            }
        }

        // 添加到舞台
        app.stage.addChild(model);
        
        console.log('✅ 模型已添加到舞台');
        
        // 生成动作按钮
        createMotionButtons();
    } catch (error) {
        console.error('❌ 模型加载失败:', error);
        throw error;
    }
}

// ========== 设置滑块控制 ==========
function setupSliders() {
    console.log('🎚️ 开始设置滑块控制...');
    console.log('📌 coreModel 状态:', coreModel ? '✅ 存在' : '❌ 不存在');
    
    const sliders = {
        'param-angle-y': { param: 'ParamAngleY', display: 'param-angle-y-value', unit: '°' },
        'param-angle-z': { param: 'ParamAngleZ', display: 'param-angle-z-value', unit: '°' },
        'param-angle-x': { param: 'ParamAngleX', display: 'param-angle-x-value', unit: '°' },
        'param-eye-x': { param: 'ParamEyeBallX', display: 'param-eye-x-value', unit: '' },
        'param-eye-y': { param: 'ParamEyeBallY', display: 'param-eye-y-value', unit: '' },
        'param-eye-l': { param: 'ParamEyeLOpen', display: 'param-eye-l-value', unit: '%', mult: 100 },
        'param-eye-r': { param: 'ParamEyeROpen', display: 'param-eye-r-value', unit: '%', mult: 100 },
        'param-mouth': { param: 'ParamMouthOpenY', display: 'param-mouth-value', unit: '%', mult: 100 },
        'param-mouth-form': { param: 'ParamMouthForm', display: 'param-mouth-form-value', unit: '' },
        'param-body-y': { param: 'ParamBodyAngleY', display: 'param-body-y-value', unit: '°' },
    };

    Object.entries(sliders).forEach(([id, config]) => {
        const slider = document.getElementById(id);
        const display = document.getElementById(config.display);
        
        if (!slider) {
            console.warn(`❌ 找不到滑块: ${id}`);
            return;
        }
        if (!display) {
            console.warn(`❌ 找不到显示元素: ${config.display}`);
            return;
        }
        
        slider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            const displayValue = config.mult ? (value * config.mult).toFixed(0) : value.toFixed(1);
            display.textContent = displayValue + config.unit;
            
            console.log(`🎚️ 滑块 ${id} 改变: ${config.param} = ${value}`);
            
            if (!coreModel) {
                console.error('❌ coreModel 不存在！');
                return;
            }
            
            if (!coreModel.setParameterValueById) {
                console.error('❌ setParameterValueById 方法不存在！');
                console.log('coreModel 可用方法:', Object.keys(coreModel));
                return;
            }
            
            try {
                coreModel.setParameterValueById(config.param, value);
                console.log(`✅ 参数已设置: ${config.param} = ${value}`);
                
                // 验证是否设置成功
                const currentValue = coreModel.getParameterValueById?.(config.param);
                console.log(`🔍 当前值: ${currentValue}`);
            } catch (error) {
                console.error(`❌ 设置参数失败: ${config.param}`, error);
            }
        });
        
        console.log(`✅ 滑块已设置: ${id} -> ${config.param}`);
    });
    
    console.log('✅ 滑块控制设置完成！');
}

// ========== 动态生成动作按钮 ==========
function createMotionButtons() {
    const container = document.getElementById('motion-buttons');
    if (!container) return;
    
    // 生成 26 个动作按钮
    for (let i = 0; i < 26; i++) {
        const button = document.createElement('button');
        button.textContent = `M${i + 1}`;
        button.style.cssText = 'padding: 8px 4px; font-size: 12px; min-width: 0;';
        button.onclick = () => playMotion(i);
        container.appendChild(button);
    }
    
    console.log('✅ 已生成 26 个动作按钮');
}

// ========== 播放动作 ==========
window.playMotion = async function(motionIndex) {
    if (!model) {
        console.error('模型未加载');
        return;
    }

    stopMotion();

    console.log(`▶️  播放模型自带动作 #${motionIndex + 1}`);
    document.getElementById('current-motion').textContent = `动作 ${motionIndex + 1}`;
    
    const button = event?.target;
    if (button) button.classList.add('playing');

    try {
        // 使用 pixi-live2d-display 的动作播放 API
        // motion(group, index, priority)
        await model.motion('', motionIndex, 3);
        
        console.log('✅ 动作播放完成');
        document.getElementById('current-motion').textContent = '无';
        if (button) button.classList.remove('playing');
    } catch (e) {
        console.error('播放动作失败:', e);
        document.getElementById('current-motion').textContent = '播放失败';
        if (button) button.classList.remove('playing');
    }
};

// ========== 停止动作 ==========
window.stopMotion = function() {
    if (!model) return;
    
    try {
        // 停止模型的所有动作
        if (model.internalModel && model.internalModel.motionManager) {
            model.internalModel.motionManager.stopAllMotions();
        }
        console.log('⏹️  停止动作');
    } catch (e) {
        console.error('停止动作失败:', e);
    }
    
    document.getElementById('progress-fill').style.width = '0%';
    document.getElementById('current-motion').textContent = '无';
    document.querySelectorAll('button.playing').forEach(btn => {
        btn.classList.remove('playing');
    });
};

// ========== 插值关键帧 ==========
function interpolateKeyframes(keyframes, time) {
    if (keyframes.length === 0) return null;

    for (let i = 0; i < keyframes.length - 1; i++) {
        const kf1 = keyframes[i];
        const kf2 = keyframes[i + 1];

        if (time >= kf1.time && time <= kf2.time) {
            const ratio = (time - kf1.time) / (kf2.time - kf1.time);
            return kf1.value + (kf2.value - kf1.value) * ratio;
        }
    }

    return keyframes[keyframes.length - 1].value;
}

// ========== 重置所有参数 ==========
window.resetAllParams = function() {
    stopMotion();
    
    const sliders = document.querySelectorAll('input[type="range"]');
    sliders.forEach(slider => {
        const defaultValue = slider.getAttribute('value');
        slider.value = defaultValue;
        slider.dispatchEvent(new Event('input'));
    });

    if (coreModel && coreModel.setParameterValueById) {
        coreModel.setParameterValueById('ParamAngleX', 0);
        coreModel.setParameterValueById('ParamAngleY', 0);
        coreModel.setParameterValueById('ParamAngleZ', 0);
        coreModel.setParameterValueById('ParamEyeLOpen', 1);
        coreModel.setParameterValueById('ParamEyeROpen', 1);
        coreModel.setParameterValueById('ParamMouthOpenY', 0);
        coreModel.setParameterValueById('ParamMouthForm', 0);
        coreModel.setParameterValueById('ParamBodyAngleY', 0);
    }

    console.log('✅ 参数已重置');
};

// ========== 自动眨眼 ==========
window.toggleAutoBlink = function() {
    autoBlink = !autoBlink;
    const button = document.getElementById('blink-toggle');
    button.textContent = autoBlink ? '关闭自动眨眼' : '开启自动眨眼';

    if (autoBlink) {
        blinkInterval = setInterval(() => {
            if (!currentAnimation) {
                playMotion('blink');
            }
        }, 3000 + Math.random() * 2000);
    } else {
        if (blinkInterval) clearInterval(blinkInterval);
    }

    console.log(autoBlink ? '✅ 自动眨眼已开启' : '⏸️ 自动眨眼已关闭');
};

// ========== 导出参数 ==========
window.exportParams = function() {
    if (!coreModel) return;

    const params = {};
    const count = coreModel.getParameterCount?.() || 0;
    
    for (let i = 0; i < count; i++) {
        try {
            const id = coreModel.getParameterIds?.()?.[i];
            const value = coreModel.getParameterValueById?.(id);
            if (id && value !== undefined) {
                params[id] = value;
            }
        } catch (e) {
            // 忽略错误
        }
    }

    console.log('📤 当前参数:', params);
    console.log('📋 JSON:', JSON.stringify(params, null, 2));
    alert('参数已导出到控制台！按 F12 查看');
};

// ========== 测试所有参数 ==========
window.testAllParams = function() {
    if (!coreModel) {
        alert('模型未加载！');
        return;
    }

    console.log('\n\n🧪 ========== 开始测试所有参数 ==========');
    const count = coreModel.getParameterCount?.() || 0;
    console.log(`📊 共有 ${count} 个参数\n`);
    
    // 先列出所有参数
    console.log('📋 所有参数列表：');
    const allParams = [];
    for (let i = 0; i < count; i++) {
        const paramId = coreModel.getParameterIds?.()?.[i];
        const min = coreModel.getParameterMinimumValues?.()?.[i];
        const max = coreModel.getParameterMaximumValues?.()?.[i];
        const defaultValue = coreModel.getParameterDefaultValues?.()?.[i];
        const current = coreModel.getParameterValueById?.(paramId);
        
        allParams.push({
            index: i,
            id: paramId,
            min,
            max,
            default: defaultValue,
            current
        });
        
        console.log(`  [${i}] ${paramId}`);
        console.log(`      范围: ${min} ~ ${max}, 默认: ${defaultValue}, 当前: ${current}`);
    }
    
    console.log('\n🎬 现在开始依次测试每个参数（观察模型变化）...\n');
    
    // 依次测试每个参数
    let index = 0;
    const testInterval = setInterval(() => {
        if (index >= count) {
            clearInterval(testInterval);
            console.log('\n✅ ========== 测试完成 ==========');
            console.log('📋 参数名称JSON:', JSON.stringify(allParams.map(p => p.id), null, 2));
            alert('测试完成！查看控制台看所有27个参数的名称');
            return;
        }

        const param = allParams[index];
        
        if (param.id) {
            console.log(`\n🎯 [${index}/${count}] 测试: ${param.id}`);
            
            try {
                // 设置为最大值
                coreModel.setParameterValueById(param.id, param.max);
                const newValue = coreModel.getParameterValueById?.(param.id);
                console.log(`   ✅ 已设置为最大值: ${param.max}, 实际值: ${newValue}`);
                
                // 等待一下再设置回默认值
                setTimeout(() => {
                    coreModel.setParameterValueById(param.id, param.default);
                    console.log(`   ↩️  已恢复默认值: ${param.default}`);
                }, 300);
            } catch (e) {
                console.error(`   ❌ 设置失败:`, e.message);
            }
        }
        
        index++;
    }, 600);
    
    alert('开始测试！会依次测试27个参数，每个停留0.6秒\n观察模型变化并查看控制台');
};

// ========== 页面加载完成后初始化 ==========
window.addEventListener('load', () => {
    setTimeout(() => {
        if (typeof PIXI !== 'undefined') {
            init();
        } else {
            document.getElementById('loading').innerHTML = `
                <div style="color: #ff6b6b;">
                    <h3>库加载失败</h3>
                    <p>无法加载 PIXI.js 库</p>
                </div>
            `;
        }
    }, 500);
});

