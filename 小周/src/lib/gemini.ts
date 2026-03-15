export async function transcribeAudio(base64Audio: string, mimeType: string): Promise<string> {
  try {
    const response = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64Audio, mimeType })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Transcription error:', error);
    throw new Error('音频转录失败，请重试。');
  }
}

export async function extractPdfText(pdfBase64: string): Promise<string> {
  try {
    const response = await fetch('/api/extract-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64 })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('PDF extraction error:', error);
    throw new Error('PDF解析失败，请重试。');
  }
}

export async function generateTutorial(transcript: string, pdfText?: string): Promise<string> {
  try {
    const response = await fetch('/api/generate-tutorial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript, pdfText })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Tutorial generation error:', error);
    throw new Error('教程生成失败，请重试。');
  }
}

export async function answerQuestion(transcript: string, tutorial: string, history: {role: string, content: string}[], question: string, pdfText?: string): Promise<string> {
  try {
    const response = await fetch('/api/answer-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript, tutorial, history, question, pdfText })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('QA error:', error);
    throw new Error('答疑请求失败，请重试。');
  }
}

export async function explainQuestions(pdfBase64: string): Promise<string> {
  try {
    const response = await fetch('/api/explain-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64 })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Explain questions error:', error);
    throw new Error('题库解析失败，请重试。');
  }
}

export async function analyzeTranscripts(transcripts: string[]): Promise<string> {
  try {
    const response = await fetch('/api/analyze-transcripts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcripts })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Analyze transcripts error:', error);
    throw new Error('课堂转录分析失败，请重试。');
  }
}

export async function generateMockExam(pdfBase64?: string, transcripts?: string[]): Promise<string> {
  try {
    const response = await fetch('/api/generate-mock-exam', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, transcripts })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Generate mock exam error:', error);
    throw new Error('模拟试卷生成失败，请重试。');
  }
}

export async function answerReviewQuestion(contextText: string, history: {role: string, content: string}[], question: string): Promise<string> {
  try {
    const response = await fetch('/api/answer-review-question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contextText, history, question })
    });
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    return data.text;
  } catch (error) {
    console.error('Review QA error:', error);
    throw new Error('复习答疑请求失败，请重试。');
  }
}
