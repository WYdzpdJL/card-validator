export default async (req, context) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };
    
    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers });
    }
    
    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ success: false, message: 'Method not allowed' }), {
            status: 405, headers
        });
    }
    
    try {
        const { cardKey } = await req.json();
        
        if (!cardKey || cardKey.trim() === '') {
            return new Response(JSON.stringify({ success: false, message: '请输入卡密' }), {
                status: 200, headers
            });
        }
        
        // 从KV存储读取卡密
        const cardData = await context.env.KV.get(cardKey.toUpperCase(), { type: 'json' });
        
        if (!cardData) {
            return new Response(JSON.stringify({ success: false, message: '卡密不存在' }), {
                status: 200, headers
            });
        }
        
        if (cardData.used) {
            return new Response(JSON.stringify({ success: false, message: '卡密已被使用' }), {
                status: 200, headers
            });
        }
        
        const now = Date.now();
        if (now > cardData.expiryTime) {
            return new Response(JSON.stringify({ success: false, message: '卡密已过期' }), {
                status: 200, headers
            });
        }
        
        cardData.used = true;
        cardData.usedAt = now;
        
        await context.env.KV.put(cardKey.toUpperCase(), JSON.stringify(cardData));
        
        return new Response(JSON.stringify({
            success: true,
            cardType: cardData.type,
            expiryDate: new Date(cardData.expiryTime).toLocaleString('zh-CN'),
            message: `验证成功！获得${cardData.type}`
        }), { status: 200, headers });
        
    } catch (error) {
        return new Response(JSON.stringify({ success: false, message: '服务器错误' }), {
            status: 500, headers
        });
    }
};