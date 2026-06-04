function generateCardKey() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let key = '';
    for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
            key += chars[Math.floor(Math.random() * chars.length)];
        }
        if (i < 3) key += '-';
    }
    return key;
}

function getExpiryHours(type) {
    const map = { '日卡': 24, '周卡': 168, '月卡': 720 };
    return map[type] || 24;
}

export default async (req, context) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Content-Type': 'application/json'
    };
    
    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers });
    }
    
    // 登录处理
    if (req.method === 'POST') {
        const body = await req.json();
        if (body.action === 'login') {
            const expectedPassword = context.env.ADMIN_PASSWORD || 'admin123';
            if (body.password === expectedPassword) {
                const token = 'token_' + Date.now();
                return new Response(JSON.stringify({ success: true, token }), { status: 200, headers });
            } else {
                return new Response(JSON.stringify({ success: false, message: '密码错误' }), {
                    status: 401, headers
                });
            }
        }
    }
    
    // 验证token
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ success: false, message: '未授权' }), {
            status: 401, headers
        });
    }
    
    try {
        // GET - 获取列表或统计
        if (req.method === 'GET') {
            const url = new URL(req.url);
            const action = url.searchParams.get('action');
            
            if (action === 'stats') {
                const list = await context.env.KV.get('card_list', { type: 'json' }) || [];
                const now = Date.now();
                const stats = {
                    total: list.length,
                    used: list.filter(c => c.used).length,
                    unused: list.filter(c => !c.used && now <= c.expiryTime).length,
                    expired: list.filter(c => !c.used && now > c.expiryTime).length
                };
                return new Response(JSON.stringify({ success: true, stats }), { status: 200, headers });
            }
            
            if (action === 'export') {
                const list = await context.env.KV.get('card_list', { type: 'json' }) || [];
                const csv = [['卡密','类型','状态','生成时间','使用时间','有效期至']];
                const now = Date.now();
                list.forEach(card => {
                    const status = card.used ? '已使用' : (now > card.expiryTime ? '已过期' : '未使用');
                    csv.push([
                        card.key, card.type, status,
                        new Date(card.createdAt).toLocaleString('zh-CN'),
                        card.usedAt ? new Date(card.usedAt).toLocaleString('zh-CN') : '',
                        new Date(card.expiryTime).toLocaleString('zh-CN')
                    ]);
                });
                const csvContent = csv.map(row => row.join(',')).join('\n');
                return new Response(csvContent, {
                    status: 200,
                    headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename=cards.csv' }
                });
            }
            
            // 获取卡密列表
            const cards = await context.env.KV.get('card_list', { type: 'json' }) || [];
            return new Response(JSON.stringify({ success: true, cards }), { status: 200, headers });
        }
        
        // POST - 生成或导入
        if (req.method === 'POST') {
            const body = await req.json();
            const { action } = body;
            
            if (action === 'generate') {
                const { type, quantity = 1 } = body;
                const expiryHours = getExpiryHours(type);
                const newCards = [];
                const cardList = await context.env.KV.get('card_list', { type: 'json' }) || [];
                
                for (let i = 0; i < quantity; i++) {
                    let cardKey, isUnique = false;
                    while (!isUnique) {
                        cardKey = generateCardKey();
                        if (!cardList.find(c => c.key === cardKey)) isUnique = true;
                    }
                    
                    const cardData = {
                        key: cardKey,
                        type: type,
                        expiryTime: Date.now() + (expiryHours * 3600000),
                        used: false,
                        createdAt: Date.now()
                    };
                    
                    await context.env.KV.put(cardKey, JSON.stringify(cardData));
                    cardList.push(cardData);
                    newCards.push(cardKey);
                }
                
                await context.env.KV.put('card_list', JSON.stringify(cardList));
                return new Response(JSON.stringify({ success: true, cards: newCards }), { status: 200, headers });
            }
            
            if (action === 'import') {
                const { cards: cardKeys, type } = body;
                const expiryHours = getExpiryHours(type);
                const cardList = await context.env.KV.get('card_list', { type: 'json' }) || [];
                let imported = 0;
                
                for (const cardKey of cardKeys) {
                    if (!cardList.find(c => c.key === cardKey)) {
                        const cardData = {
                            key: cardKey,
                            type: type,
                            expiryTime: Date.now() + (expiryHours * 3600000),
                            used: false,
                            createdAt: Date.now()
                        };
                        await context.env.KV.put(cardKey, JSON.stringify(cardData));
                        cardList.push(cardData);
                        imported++;
                    }
                }
                
                await context.env.KV.put('card_list', JSON.stringify(cardList));
                return new Response(JSON.stringify({ success: true, count: imported }), { status: 200, headers });
            }
        }
        
        // DELETE - 删除卡密
        if (req.method === 'DELETE') {
            const { cardKey } = await req.json();
            const cardList = await context.env.KV.get('card_list', { type: 'json' }) || [];
            const filtered = cardList.filter(c => c.key !== cardKey);
            await context.env.KV.put('card_list', JSON.stringify(filtered));
            await context.env.KV.delete(cardKey);
            return new Response(JSON.stringify({ success: true }), { status: 200, headers });
        }
        
    } catch (error) {
        return new Response(JSON.stringify({ success: false, message: error.message }), {
            status: 500, headers
        });
    }
};