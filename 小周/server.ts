import express from "express";
import { createServer as createViteServer } from "vite";
import OpenAI from "openai";
import path from "path";
import { GoogleGenAI } from "@google/genai";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  // Initialize DeepSeek client
  const openai = new OpenAI({
    baseURL: "https://api.deepseek.com",
    apiKey: process.env.DEEPSEEK_API_KEY || "sk-819e5d51e2c74d6b85df9b38b2e391fd",
  });

  // Initialize Gemini client for audio transcription (DeepSeek doesn't support audio natively)
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  // API Routes
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { base64Audio, mimeType } = req.body;
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            parts: [
              { inlineData: { data: base64Audio, mimeType } },
              { text: "Please transcribe this classroom audio accurately. IMPORTANT: You must translate the entire transcription into fluent, natural Chinese (Simplified). Output ONLY the Chinese translation. If the audio is empty or unintelligible, return \"未检测到语音 (No speech detected).\"" }
            ]
          }
        ]
      });
      res.json({ text: response.text || "未生成转录内容。" });
    } catch (error) {
      console.error("Transcription error:", error);
      res.status(500).json({ error: "音频转录失败，请重试。" });
    }
  });

  // Helper to extract text from PDF using Gemini
  async function extractTextFromPdf(base64Data: string): Promise<string> {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            parts: [
              { inlineData: { data: base64Data, mimeType: "application/pdf" } },
              { text: "Extract all the text from this PDF document. Do not summarize, just output the raw text." }
            ]
          }
        ]
      });
      return response.text || "";
    } catch (error) {
      console.error("PDF extraction error:", error);
      return "";
    }
  }

  app.post("/api/extract-pdf", async (req, res) => {
    try {
      const { pdfBase64 } = req.body;
      if (!pdfBase64) {
        return res.status(400).json({ error: "No PDF provided." });
      }
      const text = await extractTextFromPdf(pdfBase64);
      res.json({ text });
    } catch (error) {
      console.error("PDF extraction error:", error);
      res.status(500).json({ error: "PDF extraction failed." });
    }
  });

  app.post("/api/generate-tutorial", async (req, res) => {
    try {
      const { transcript, pdfBase64, pdfText: providedPdfText } = req.body;
      
      let pdfText = providedPdfText || "";
      if (!pdfText && pdfBase64) {
        pdfText = await extractTextFromPdf(pdfBase64);
      }
      
      let prompt = `你是一个专门为在【马来西亚】学习【工商管理 (Business Administration)】的中国留学生服务的AI高级导师。请根据以下课堂内容的中文翻译，生成一份极度详细、对初学者极其友好的中文学习教程（Markdown格式）。

      你的目标是把复杂的商业概念用最简单的“大白话”讲清楚，让零基础的同学也能瞬间秒懂。对于关键的学术名词，请在中文后保留【英文原词】，方便留学生对照英文课件复习。

      【核心定制要求】：
      必须结合马来西亚的实际商业环境、地缘因素和经济特点进行解析。例如，可以引用马来西亚本地企业（如 Grab, Maybank, Petronas, AirAsia）、东南亚（ASEAN）市场动态、大马多元文化职场、伊斯兰金融（若相关）、令吉（RM）汇率波动等本土化案例，让学生更有代入感。

      要求：
      1. **吸引人的标题与导读**：用轻松的语气开场，说明这节课的核心价值（为什么要学这个）。
      2. **Mermaid 思维导图**：使用 Mermaid.js 语法（\`\`\`mermaid 代码块）生成一个涵盖核心知识点的思维导图（推荐使用 mindmap 或 graph LR）。
      3. **学习目标**：清晰的要点列表。
      4. **“保姆级”概念拆解**：用生活化的比喻解释复杂概念。多问“为什么”和“怎么做”。
      5. **中英对照**：关键术语必须标出对应的英文，例如：沉没成本 (Sunk Cost)。
      6. **大马本土化案例分析**：结合录音中的例子，或者补充通俗易懂的马来西亚本土商业案例来解释理论。
      7. **课后总结与行动建议**：快速回顾，并给出复习建议。

      课堂内容翻译：
      ${transcript}`;

      if (pdfText) {
        prompt = `【附加课件内容】：请结合以下提供的 PDF 课件内容，将其与课堂转录内容融合，生成更全面、准确的教程。\n\n课件内容：\n${pdfText}\n\n` + prompt;
      }

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "未生成教程。" });
    } catch (error) {
      console.error("Tutorial generation error:", error);
      res.status(500).json({ error: "教程生成失败，请重试。" });
    }
  });

  app.post("/api/answer-question", async (req, res) => {
    try {
      const { transcript, tutorial, history, question, pdfBase64, pdfText: providedPdfText } = req.body;
      
      let pdfText = providedPdfText || "";
      if (!pdfText && pdfBase64) {
        pdfText = await extractTextFromPdf(pdfBase64);
      }
      
      const historyText = history.map((msg: any) => `${msg.role === "user" ? "学生" : "AI导师"}: ${msg.content}`).join("\n");
      
      let prompt = `你是一个专门为在【马来西亚】学习【工商管理 (Business Administration)】的中国留学生服务的AI高级导师。
      学生对刚才的课程内容有一些疑惑，请你进行详细、耐心的解答。

      【背景信息】：
      课堂转录内容：${transcript || "暂无"}
      已生成的教程：${tutorial || "暂无"}

      【历史对话】：
      ${historyText}

      【学生的新问题】：
      ${question}

      【回答要求】：
      1. 语气亲切、鼓励，像一位耐心的大学教授。
      2. 必须结合【马来西亚工商管理】的实际情况（如大马本地企业案例 Grab/Maybank/Petronas、东南亚市场、多元文化职场、政策环境等）来解释，让抽象的商业理论落地。
      3. 尽量用大白话和生动的比喻，针对学生没听懂的地方进行“降维打击”式的解析。
      4. 使用 Markdown 格式排版，关键英文术语请保留。`;

      if (pdfText) {
        prompt = `【附加课件内容】：这是本节课的 PDF 课件内容，请在回答问题时参考。\n\n课件内容：\n${pdfText}\n\n` + prompt;
      }

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "抱歉，我暂时无法回答这个问题。" });
    } catch (error) {
      console.error("QA error:", error);
      res.status(500).json({ error: "答疑请求失败，请重试。" });
    }
  });

  app.post("/api/explain-questions", async (req, res) => {
    try {
      const { pdfBase64 } = req.body;
      
      let pdfText = "";
      if (pdfBase64) {
        pdfText = await extractTextFromPdf(pdfBase64);
      }
      
      const prompt = `你是一个专门为在【马来西亚】学习【工商管理】的中国留学生服务的AI高级导师。
      请对这份上传的题库/试卷内容进行极其详细的、一步步的逐题解析。
      
      【题库内容】：
      ${pdfText}
      
      要求：
      1. **提取与翻译**：提取出题目内容（如果是英文，请附带准确的中文翻译）。
      2. **标准答案**：明确给出正确答案。
      3. **保姆级解析**：一步步详细解析：为什么选这个答案？其他选项为什么错？解题的核心思路是什么？
      4. **大马商业语境拓展**：这个题目关联了哪些工商管理的核心知识点？请务必结合马来西亚的商业环境（如本地企业案例 Grab/AirAsia、市场环境、政策）进行拓展说明，帮助学生举一反三。
      5. 使用 Markdown 排版，结构清晰，每道题之间用分隔线分开。`;

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "未生成解析。" });
    } catch (error) {
      console.error("Explain questions error:", error);
      res.status(500).json({ error: "题库解析失败，请重试。" });
    }
  });

  app.post("/api/analyze-transcripts", async (req, res) => {
    try {
      const { transcripts } = req.body;
      
      const prompt = `你是一个专门为在【马来西亚】学习【工商管理】的中国留学生服务的AI高级导师。
      以下是学生过去几节课的课堂转录内容摘要。请你进行深度的期末复习分析，生成一份权威的复习指南。
      
      要求：
      1. **全局知识图谱**：使用 Mermaid.js (mindmap 或 graph LR) 绘制涵盖这些课程核心概念的知识图谱。必须包含 \`\`\`mermaid 代码块。
      2. **高频考点预测**：总结出3-5个最可能考的核心主题，并解释为什么重要。
      3. **重难点/易错点剖析**：指出学生在这些概念中容易混淆的地方（例如：沉没成本 vs 机会成本），并用大白话和马来西亚本土案例（如 Grab, Petronas）澄清。
      4. **复习行动指南**：给学生（小周）提供具体的复习建议和时间分配策略。

      课堂转录内容：
      ${transcripts.join("\n\n---\n\n")}`;

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "未生成复习大纲。" });
    } catch (error) {
      console.error("Analyze transcripts error:", error);
      res.status(500).json({ error: "课堂转录分析失败，请重试。" });
    }
  });

  app.post("/api/generate-mock-exam", async (req, res) => {
    try {
      const { pdfBase64, transcripts } = req.body;
      
      let pdfText = "";
      if (pdfBase64) {
        pdfText = await extractTextFromPdf(pdfBase64);
      }
      
      let prompt = `你是一个专门为在【马来西亚】学习【工商管理】的中国留学生服务的AI高级导师。
      请根据课堂转录内容的知识点，以及提供的历史试卷（如有）的风格，生成一份【全新的期末模拟预测卷】。

      要求：
      1. **试卷结构**：
         - Section A: 单选题 (5题)
         - Section B: 简答题 (3题)
         - Section C: 综合案例分析题 (1题) - 必须基于马来西亚本土商业环境（如：分析 AirAsia 的成本领先战略，或 Maybank 的数字化转型）。
      2. **语言**：题目请使用中英双语对照（模拟真实的马来西亚大学留学生考试环境）。
      3. **答案与解析**：在试卷的最后，提供极其详细的参考答案和评分标准（Rubric）。请用明确的分隔符（如 \`---\` 和大标题）将题目和答案分开，方便学生先做题后对答案。

      历史课堂内容参考：
      ${transcripts && transcripts.length > 0 ? transcripts.join("\n\n") : "无（请根据标准的马来西亚工商管理本科大纲出题）"}`;

      if (pdfText) {
        prompt = `【参考历史试卷】：请参考这份上传的历史试卷内容的难度、题型和出题风格。\n\n试卷内容：\n${pdfText}\n\n` + prompt;
      }

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "未生成模拟试卷。" });
    } catch (error) {
      console.error("Generate mock exam error:", error);
      res.status(500).json({ error: "模拟试卷生成失败，请重试。" });
    }
  });

  app.post("/api/answer-review-question", async (req, res) => {
    try {
      const { contextText, history, question } = req.body;
      
      const historyText = history.map((msg: any) => `${msg.role === "user" ? "小周" : "小金"}: ${msg.content}`).join("\n");
      
      const prompt = `你叫“小金”，是专门为在【马来西亚】学习【工商管理】的中国留学生“小周”服务的AI学习小帮手。
      小周在期末复习时遇到了一些问题，请你进行详细、耐心的解答。

      【当前复习上下文（可能是题库解析、复习大纲或模拟卷）】：
      ${contextText || "暂无"}

      【历史对话】：
      ${historyText}

      【小周的新问题】：
      ${question}

      【回答要求】：
      1. 语气亲切、鼓励，自称“小金”，称呼用户为“小周”。
      2. 必须结合【马来西亚工商管理】的实际情况（如大马本地企业案例、东南亚市场等）来解释。
      3. 尽量用大白话和生动的比喻，针对小周没听懂的地方进行“降维打击”式的解析。
      4. 使用 Markdown 格式排版，关键英文术语请保留。`;

      const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt }],
        model: "deepseek-chat",
      });

      res.json({ text: completion.choices[0].message.content || "抱歉，我暂时无法回答这个问题。" });
    } catch (error) {
      console.error("Review QA error:", error);
      res.status(500).json({ error: "复习答疑请求失败，请重试。" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
