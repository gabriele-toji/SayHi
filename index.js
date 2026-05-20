import { pipeline } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';

let qaPipeline = null;
let quizData = { questions: [], currentIdx: 0, score: 0 };
const $ = (id) => document.getElementById(id);

async function initAI() {
    try {
        qaPipeline = await pipeline('question-answering', 'Xenova/distilbert-base-uncased-distilled-squad');
        $('status-dot').classList.add('ready');
        $('status-text').textContent = 'Pronto!';
        $('btn-send').disabled = false;
    } catch (e) { $('status-text').textContent = 'Errore'; }
}
initAI();

document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.onclick = () => {
        document.querySelectorAll('.nav-btn, .content-section').forEach(el => el.classList.remove('active'));
        btn.classList.add('active');
        $(btn.dataset.target).classList.add('active');
    };
});

$('file-input').onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        $('context-area').value = ev.target.result;
        $('file-name').textContent = '✓ ' + file.name;
    };
    reader.readAsText(file);
};

$('btn-summarize').onclick = () => {
    const text = $('context-area').value.trim();
    if (text.length < 50) return alert("Testo troppo corto!");
    
    // Estrai frasi
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    if (sentences.length <= 2) {
        $('summary-box').classList.remove('hidden');
        $('summary-text').textContent = text;
        return;
    }
    
    // Pulisci testo e calcola frequenza parole chiave
    const cleanText = text.toLowerCase().replace(/[^a-z\s]/g, '');
    const words = cleanText.split(/\s+/).filter(w => w.length > 4);
    const freq = {};
    words.forEach(w => freq[w] = (freq[w] || 0) + 1);
    
    // Ordina per frequenza e prendi top 10
    const topWords = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0]);
    
    // Punteggia frasi in base a parole chiave
    const scored = sentences.map((s, i) => {
        let score = 0;
        topWords.forEach(w => { if (s.toLowerCase().includes(w)) score++; });
        score += (i === 0 ? 2 : 0); // Bonus prima frase
        return { s: s.trim(), score };
    });
    
    // Prendi le 2-3 frasi con score più alto
    const topSentences = scored.sort((a, b) => b.score - a.score).slice(0, Math.min(3, Math.ceil(sentences.length / 3)));
    const summary = topSentences.sort((a, b) => sentences.indexOf(a.s + '.') - sentences.indexOf(b.s + '.')).map(x => x.s).join(' ');
    
    $('summary-box').classList.remove('hidden');
    $('summary-text').textContent = summary;
};

function getPertinenceLevel(score) {
    if (score >= 0.5) return { level: 'Pertinente', class: 'high', color: 'verde' };
    if (score >= 0.15) return { level: 'Poco pertinente', class: 'medium', color: 'giallo' };
    return { level: 'Non pertinente', class: 'low', color: 'rosso' };
}

async function searchWikipedia(query) {
    try {
        const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`;
        const response = await fetch(url);
        if (!response.ok) return null;
        const data = await response.json();
        return data.extract || null;
    } catch (err) {
        return null;
    }
}

$('btn-send').onclick = async () => {
    const context = $('context-area').value.trim();
    const question = $('question-input').value.trim();
    const mode = $('question-mode').value;
    
    if (!question) return alert("Scrivi una domanda!");
    if (mode === 'context' && !context) return alert("Inserisci un contesto!");
    
    $('btn-send').disabled = true;
    $('answer-text').textContent = "⏳ Sto elaborando...";
    $('answer-box').classList.remove('hidden');

    try {
        let answer = '';
        let score = 0;
        
        if (mode === 'context') {
            const result = await qaPipeline(question, context);
            answer = result.answer || "Non trovato nel contesto.";
            score = result.score;
        } else {
            // Modalità libera: cerca su Wikipedia
            $('answer-text').textContent = "🔍 Ricerca online...";
            const wikiResult = await searchWikipedia(question);
            if (wikiResult) {
                answer = wikiResult.substring(0, 300) + (wikiResult.length > 300 ? '...' : '');
                score = 0.8;
            } else {
                answer = "Scusa, non ho trovato informazioni su \"" + question + "\" su Wikipedia. Prova con un argomento diverso.";
                score = 0.3;
            }
        }
        
        $('answer-text').textContent = answer;
        
        // Aggiorna pertinenza
        const pert = getPertinenceLevel(score);
        $('pert-badge').className = 'badge ' + pert.class;
        $('pert-badge').textContent = pert.level;
        $('pert-score').textContent = Math.round(score * 100) + '%';
        
        // Aggiungi a cronologia
        const item = document.createElement('div');
        item.className = 'history-item';
        item.innerHTML = `<div class="history-q">Q: ${question}</div><p>${answer.substring(0, 80)}...</p>`;
        $('history-list').prepend(item);
        
    } catch (err) {
        $('answer-text').textContent = "Errore durante l'elaborazione.";
    }
    $('btn-send').disabled = false;
    $('question-input').value = "";
};

$('btn-start-quiz').onclick = () => {
    const context = $('context-area').value.trim();
    const sentences = context.split(/[.!?]+/).filter(s => s.trim().split(' ').length > 5);
    
    if (sentences.length < 3) return alert("Inserisci un testo più lungo!");
    
    quizData.questions = sentences.slice(0, 5).map(s => {
        const words = s.trim().split(' ');
        const idx = Math.floor(Math.random() * words.length);
        const answer = words[idx].replace(/[^a-zA-Z]/g, '').toLowerCase();
        const question = words.map((w, i) => i === idx ? '_____' : w).join(' ');
        return { question, answer };
    });
    
    quizData.currentIdx = 0;
    quizData.score = 0;
    $('quiz-area').classList.remove('hidden');
    showQuizQuestion();
};

function showQuizQuestion() {
    const q = quizData.questions[quizData.currentIdx];
    $('quiz-counter').textContent = `Domanda ${quizData.currentIdx + 1} di ${quizData.questions.length}`;
    $('progress-fill').style.width = ((quizData.currentIdx / quizData.questions.length) * 100) + '%';
    $('quiz-question').innerHTML = q.question.replace('_____', '<span style="color: var(--primary); font-weight: bold;">_____</span>');
    $('quiz-input').value = "";
    $('quiz-feedback').classList.add('hidden');
}

$('btn-check-quiz').onclick = () => {
    const ans = $('quiz-input').value.trim().toLowerCase().replace(/[^a-zA-Z]/g, '');
    const correct = quizData.questions[quizData.currentIdx].answer;
    
    if (ans === correct) {
        quizData.score++;
        $('quiz-feedback').className = 'feedback-correct';
        $('quiz-feedback').textContent = '✓ Corretto!';
    } else {
        $('quiz-feedback').className = 'feedback-wrong';
        $('quiz-feedback').textContent = '✗ Sbagliato! Era: ' + correct;
    }
    $('quiz-feedback').classList.remove('hidden');
    
    quizData.currentIdx++;
    if (quizData.currentIdx < quizData.questions.length) {
        setTimeout(showQuizQuestion, 2000);
    } else {
        setTimeout(() => {
            $('quiz-area').innerHTML = `<h3>🎉 Quiz Completato!</h3><p style="font-size: 1.5rem; color: var(--primary); margin-top: 1rem;">Punteggio: ${quizData.score}/${quizData.questions.length}</p>`;
        }, 2000);
    }
};

$('question-input').onkeydown = (e) => { if (e.key === 'Enter') $('btn-send').click(); };
$('quiz-input').onkeydown = (e) => { if (e.key === 'Enter') $('btn-check-quiz').click(); };
