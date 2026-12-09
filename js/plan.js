// This key is visible to anyone who can access the page.
const GROQ_API_KEY = 'my_key';

function formatDietPlan(content) {
    const parser = new marked.Marked({ gfm: true, breaks: true });
    const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    parser.use({
        extensions: [
            {
                name: 'dietMathBlock',
                level: 'block',
                start: src => {
                    const index = src.search(/^(?:\\\[|\[|\$\$)/m);
                    return index === -1 ? undefined : index;
                },
                tokenizer: src => {
                    const match = /^(?:\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|\[[ \t]*\r?\n([\s\S]*?)\r?\n\])/.exec(src);
                    if (!match) return;
                    const text = match[1] ?? match[2] ?? match[3];
                    if (match[3] !== undefined && !/[=^_\\]/.test(text)) return;
                    return { type: 'dietMathBlock', raw: match[0], text };
                },
                renderer: token => `<pre class="diet-math-display">${escapeHtml(token.text)}</pre>`,
            },
            {
                name: 'dietMathInline',
                level: 'inline',
                start: src => {
                    const index = src.search(/\\\(|\$/);
                    return index === -1 ? undefined : index;
                },
                tokenizer: src => {
                    const match = /^(?:\\\((.+?)\\\)|\$(?![\s$])([^\n$]*?[^\s$])\$)/.exec(src);
                    if (!match) return;
                    return { type: 'dietMathInline', raw: match[0], text: match[1] ?? match[2] };
                },
                renderer: token => `<code class="diet-math-inline">${escapeHtml(token.text)}</code>`,
            },
        ],
    });

    return DOMPurify.sanitize(parser.parse(content), {
        ALLOWED_TAGS: ['a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'li', 'ol', 'p', 'pre', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'],
        ALLOWED_ATTR: ['class', 'href', 'title', 'align'],
    });
}

document.getElementById('diet-form').addEventListener('submit', async function (e) {
    e.preventDefault();

    // Collect Data
    const formData = new FormData(e.target);
    const data = Object.fromEntries(formData.entries());

    // Show loader
    const loader = e.target.querySelector('.loader');
    loader.style.display = 'inline-block';

    // Hide the result section while loading
    document.getElementById('result-section').style.display = 'none';



    // Create the query string for the API
    const text = `Generate a personalized indian diet for a ${data.age}-year-old ${data.gender} who is ${data['activity-level']}, weighs ${data.weight} kg, and is ${data.height} ${data['height-unit']}. 
                  Include dietary preferences: ${data['diet-type']} diet. 
                  Optional considerations: allergies (${data.allergies}), health conditions (${data.conditions}), and budget (${data.budget || "not specified"}).`;


    // API call
    try {
        if (!GROQ_API_KEY || GROQ_API_KEY === 'YOUR_GROQ_API_KEY' || GROQ_API_KEY === 'key') {
            throw new Error('Set your Groq API key in js/plan.js.');
        }
        if (typeof marked === 'undefined' || typeof DOMPurify === 'undefined' || typeof katex === 'undefined') {
            throw new Error('The diet plan formatter could not be loaded. Check your internet connection and reload the page.');
        }

        const response = await fetch('https://api.groq.com/openai/v1/responses', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${GROQ_API_KEY}`,
            },
            body: JSON.stringify({
                model: 'openai/gpt-oss-120b',
                input: text,
                max_output_tokens: 8192,
            }),
        });

        if (!response.ok) {
            let message = `Groq request failed (${response.status} ${response.statusText}).`;
            if (response.headers.get('content-type')?.includes('application/json')) {
                const errorResult = await response.json();
                if (errorResult.error?.message) {
                    message += ` ${errorResult.error.message}`;
                }
            }
            throw new Error(message);
        }

        const result = await response.json();
        if (result.status !== 'completed') {
            const reason = result.error?.message || result.incomplete_details?.reason;
            throw new Error(`Groq response was ${result.status || 'missing a status'}${reason ? `: ${reason}` : '.'}`);
        }

        // Process and Display Result
        const content = (result.output || [])
            .filter(item => item.type === 'message')
            .flatMap(item => item.content || [])
            .filter(part => part.type === 'output_text' && typeof part.text === 'string')
            .map(part => part.text)
            .join('\n');
        if (!content.trim()) {
            throw new Error('Groq returned an empty diet plan.');
        }
        const dietPlanContainer = document.getElementById('diet-plan-container');

        dietPlanContainer.innerHTML = formatDietPlan(content);
        dietPlanContainer.querySelectorAll('.diet-math-display, .diet-math-inline').forEach(element => {
            katex.render(element.textContent.replace(/[\u00a0\u2000-\u200b\u202f]/g, ' '), element, {
                displayMode: element.classList.contains('diet-math-display'),
                throwOnError: false,
                trust: false,
            });
        });

        // Show the result section
        document.getElementById('result-section').style.display = 'block';
    } catch (error) {
        alert(`Failed to fetch diet plan: ${error.message}`);
        console.error(error);
    } finally {
        loader.style.display = 'none';
    }
});