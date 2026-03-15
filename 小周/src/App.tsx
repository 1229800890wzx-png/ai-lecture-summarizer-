/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect } from 'react';
import { Mic, Square, Loader2, BookOpen, FileText, AlertCircle, Download, Trash2, CheckCircle2, Globe2, Sparkles, GraduationCap, MessageSquare, Send, User, Bot, History, Plus, FileUp, X, File as FileIcon, BrainCircuit, Target, PenTool } from 'lucide-react';
import { transcribeAudio, generateTutorial, answerQuestion, explainQuestions, analyzeTranscripts, generateMockExam, answerReviewQuestion, extractPdfText } from './lib/gemini';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import SimpleMdeReact from "react-simplemde-editor";
import "easymde/dist/easymde.min.css";

type Session = {
  id: string;
  title: string;
  date: string;
  transcript: string;
  tutorial: string;
  messages: {id: string, role: 'user' | 'ai', content: string}[];
  pdfName?: string;
};

export default function App() {
  const [appMode, setAppMode] = useState<'classroom' | 'review'>('classroom');
  
  // Classroom State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  const [transcript, setTranscript] = useState('');
  const [tutorial, setTutorial] = useState('');
  const [messages, setMessages] = useState<{id: string, role: 'user' | 'ai', content: string}[]>([]);
  const [question, setQuestion] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [activeView, setActiveView] = useState<'tutorial' | 'qa'>('tutorial');
  const [error, setError] = useState('');
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [pdf, setPdf] = useState<{name: string, text: string, isExtracting?: boolean} | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Review Mode State
  const [reviewTab, setReviewTab] = useState<'explain' | 'analyze' | 'mock'>('explain');
  const [reviewPdf, setReviewPdf] = useState<{name: string, data: string} | null>(null);
  const [selectedSessions, setSelectedSessions] = useState<string[]>([]);
  const [reviewResult, setReviewResult] = useState('');
  const [reviewMessages, setReviewMessages] = useState<{id: string, role: 'user' | 'ai', content: string}[]>([]);
  const [reviewQuestion, setReviewQuestion] = useState('');
  const [isReviewProcessing, setIsReviewProcessing] = useState(false);
  const [reviewStatus, setReviewStatus] = useState('');
  const [activeReviewView, setActiveReviewView] = useState<'content' | 'qa'>('content');

  const [sessions, setSessions] = useState<Session[]>(() => {
    if (typeof window !== 'undefined') {
      const savedSessions = localStorage.getItem('classscribe_sessions');
      if (savedSessions) return JSON.parse(savedSessions);
      
      // Migration from old single-session storage
      const oldTranscript = localStorage.getItem('classscribe_transcript');
      const oldTutorial = localStorage.getItem('classscribe_tutorial');
      const oldMessages = localStorage.getItem('classscribe_messages');
      
      if (oldTranscript || oldTutorial) {
        const migratedSession: Session = {
          id: Date.now().toString(),
          title: oldTutorial ? (oldTutorial.split('\n')[0].replace(/[#*]/g, '').trim() || '历史课程') : '历史录音',
          date: new Date().toISOString(),
          transcript: oldTranscript || '',
          tutorial: oldTutorial || '',
          messages: oldMessages ? JSON.parse(oldMessages) : []
        };
        localStorage.setItem('classscribe_sessions', JSON.stringify([migratedSession]));
        return [migratedSession];
      }
    }
    return [];
  });

  const [currentSessionId, setCurrentSessionId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('classscribe_current_session') || Date.now().toString();
    }
    return Date.now().toString();
  });

  // Load initial session data if migrating or reloading
  useEffect(() => {
    const currentSession = sessions.find(s => s.id === currentSessionId);
    if (currentSession && !transcript && !tutorial) {
      setTranscript(currentSession.transcript);
      setTutorial(currentSession.tutorial);
      setMessages(currentSession.messages);
      if (currentSession.pdfName) {
        setPdf({ name: currentSession.pdfName, data: '' }); // Only restore name to save memory
      }
    }
  }, []);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isRecording) {
      timerRef.current = window.setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording]);

  useEffect(() => {
    if (transcript || tutorial || messages.length > 0) {
      const updatedSessions = [...sessions];
      const existingIndex = updatedSessions.findIndex(s => s.id === currentSessionId);
      
      const sessionData: Session = {
        id: currentSessionId,
        title: tutorial ? (tutorial.split('\n')[0].replace(/[#*]/g, '').trim() || '未命名课程') : '新录音',
        date: new Date().toISOString(),
        transcript,
        tutorial,
        messages,
        pdfName: pdf?.name
      };

      if (existingIndex >= 0) {
        updatedSessions[existingIndex] = sessionData;
      } else {
        updatedSessions.unshift(sessionData);
      }
      
      setSessions(updatedSessions);
      try {
        localStorage.setItem('classscribe_sessions', JSON.stringify(updatedSessions));
        localStorage.setItem('classscribe_current_session', currentSessionId);
        setLastSaved(new Date());
      } catch (e) {
        console.error("Storage quota exceeded", e);
      }
    }
  }, [transcript, tutorial, messages, pdf?.name, currentSessionId]);

  useEffect(() => {
    if (activeView === 'qa') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeView]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const startRecording = async () => {
    try {
      setError('');
      setTranscript('');
      setTutorial('');
      setRecordingTime(0);
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType });
        await processAudio(audioBlob, mediaRecorder.mimeType);
        
        // Stop all tracks to release microphone
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setError('无法访问麦克风，请确保已授予浏览器麦克风权限。');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const processAudio = async (blob: Blob, mimeType: string) => {
    setIsProcessing(true);
    setError('');
    
    try {
      setProcessingStatus('正在将英文录音转录并翻译为中文...');
      const base64Audio = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          const base64 = result.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const transcribedText = await transcribeAudio(base64Audio, mimeType);
      setTranscript(transcribedText);

      setProcessingStatus('正在结合课件生成保姆级中文教程与思维导图...');
      const generatedTutorial = await generateTutorial(transcribedText, pdf?.text);
      setTutorial(generatedTutorial);

    } catch (err) {
      console.error('Processing error:', err);
      setError(err instanceof Error ? err.message : '处理过程中发生未知错误。');
    } finally {
      setIsProcessing(false);
      setProcessingStatus('');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('请上传 PDF 格式的文件。');
      return;
    }
    
    setPdf({ name: file.name, text: '', isExtracting: true });
    
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        const extractedText = await extractPdfText(base64);
        setPdf({ name: file.name, text: extractedText, isExtracting: false });
      } catch (err) {
        setError('PDF解析失败，请重试。');
        setPdf(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const createNewSession = () => {
    setTranscript('');
    setTutorial('');
    setMessages([]);
    setPdf(null);
    setCurrentSessionId(Date.now().toString());
    setActiveView('tutorial');
    setShowHistory(false);
  };

  const loadSession = (session: Session) => {
    setTranscript(session.transcript);
    setTutorial(session.tutorial);
    setMessages(session.messages);
    setPdf(session.pdfName ? { name: session.pdfName, text: '' } : null);
    setCurrentSessionId(session.id);
    setActiveView('tutorial');
    setShowHistory(false);
  };

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = sessions.filter(s => s.id !== id);
    setSessions(updated);
    localStorage.setItem('classscribe_sessions', JSON.stringify(updated));
    if (id === currentSessionId) {
      createNewSession();
    }
  };

  const downloadTutorial = () => {
    const blob = new Blob([tutorial], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '留学生课堂笔记.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const clearData = () => {
    setTranscript('');
    setTutorial('');
    setMessages([]);
    setPdf(null);
    const updated = sessions.filter(s => s.id !== currentSessionId);
    setSessions(updated);
    localStorage.setItem('classscribe_sessions', JSON.stringify(updated));
    setLastSaved(null);
  };

  const handleAsk = async () => {
    if (!question.trim() || isAsking) return;
    
    const newUserMsg = { id: Date.now().toString(), role: 'user' as const, content: question.trim() };
    setMessages(prev => [...prev, newUserMsg]);
    setQuestion('');
    setIsAsking(true);

    try {
      const answer = await answerQuestion(transcript, tutorial, messages, newUserMsg.content, pdf?.text);
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'ai', content: answer }]);
    } catch (err) {
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'ai', content: '抱歉，网络似乎开小差了，请重试。' }]);
    } finally {
      setIsAsking(false);
    }
  };

  const handleReviewFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('请上传 PDF 格式的文件。');
      return;
    }
    
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1];
      setReviewPdf({ name: file.name, data: base64 });
    };
    reader.readAsDataURL(file);
  };

  const toggleSessionSelection = (id: string) => {
    setSelectedSessions(prev => 
      prev.includes(id) ? prev.filter(sId => sId !== id) : [...prev, id]
    );
  };

  const handleExplainQuestions = async () => {
    if (!reviewPdf) {
      setError('请先上传题库 PDF 文件。');
      return;
    }
    setIsReviewProcessing(true);
    setReviewStatus('正在解析题库，请稍候...');
    setError('');
    try {
      const result = await explainQuestions(reviewPdf.data);
      setReviewResult(result);
      setActiveReviewView('content');
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析题库时发生未知错误。');
    } finally {
      setIsReviewProcessing(false);
      setReviewStatus('');
    }
  };

  const handleAnalyzeTranscripts = async () => {
    if (selectedSessions.length === 0) {
      setError('请至少选择一个历史课程。');
      return;
    }
    setIsReviewProcessing(true);
    setReviewStatus('正在分析历史课程，生成复习指南...');
    setError('');
    try {
      const transcripts = selectedSessions.map(id => sessions.find(s => s.id === id)?.transcript).filter(Boolean) as string[];
      const result = await analyzeTranscripts(transcripts);
      setReviewResult(result);
      setActiveReviewView('content');
    } catch (err) {
      setError(err instanceof Error ? err.message : '分析课程时发生未知错误。');
    } finally {
      setIsReviewProcessing(false);
      setReviewStatus('');
    }
  };

  const handleGenerateMockExam = async () => {
    setIsReviewProcessing(true);
    setReviewStatus('正在生成模拟试卷...');
    setError('');
    try {
      const transcripts = selectedSessions.length > 0 
        ? selectedSessions.map(id => sessions.find(s => s.id === id)?.transcript).filter(Boolean) as string[]
        : undefined;
      const result = await generateMockExam(reviewPdf?.data, transcripts);
      setReviewResult(result);
      setActiveReviewView('content');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成模拟试卷时发生未知错误。');
    } finally {
      setIsReviewProcessing(false);
      setReviewStatus('');
    }
  };

  const handleReviewAsk = async () => {
    if (!reviewQuestion.trim() || isReviewProcessing) return;
    
    const newUserMsg = { id: Date.now().toString(), role: 'user' as const, content: reviewQuestion.trim() };
    setReviewMessages(prev => [...prev, newUserMsg]);
    setReviewQuestion('');
    setIsReviewProcessing(true);

    try {
      const answer = await answerReviewQuestion(reviewResult, reviewMessages, newUserMsg.content);
      setReviewMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'ai', content: answer }]);
    } catch (err) {
      setReviewMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'ai', content: '抱歉，网络似乎开小差了，请重试。' }]);
    } finally {
      setIsReviewProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50 text-slate-900 font-sans flex flex-col selection:bg-indigo-200">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-indigo-100 px-6 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
            <GraduationCap size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-purple-600 tracking-tight flex items-center gap-2">
              小金
              <span className="text-xs font-semibold text-indigo-600 border border-indigo-200 bg-indigo-50 px-2 py-0.5 rounded-full shadow-sm">大马工商管理专版</span>
            </h1>
            <p className="text-xs text-slate-500 font-medium flex items-center gap-1 mt-0.5">
              <Globe2 size={12} className="text-indigo-400" /> 小周的学习小帮手
            </p>
          </div>
        </div>
        
        {/* Mode Switcher */}
        <div className="absolute left-1/2 -translate-x-1/2 flex bg-slate-100/80 backdrop-blur-sm p-1 rounded-full border border-slate-200 shadow-inner">
          <button 
            onClick={() => setAppMode('classroom')} 
            className={`px-5 py-1.5 text-sm font-bold rounded-full transition-all ${appMode === 'classroom' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            课堂录制
          </button>
          <button 
            onClick={() => setAppMode('review')} 
            className={`px-5 py-1.5 text-sm font-bold rounded-full transition-all ${appMode === 'review' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            期末复习
          </button>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3">
          {appMode === 'classroom' && (
            <>
              <button 
                onClick={() => setShowHistory(true)} 
                className="flex items-center gap-2 text-slate-600 hover:text-indigo-600 font-medium text-sm px-4 py-2.5 rounded-full hover:bg-indigo-50 transition-colors border border-transparent hover:border-indigo-100"
              >
                <History size={18} />
                历史记录
              </button>
              <button 
                onClick={createNewSession} 
                className="flex items-center gap-2 text-slate-600 hover:text-indigo-600 font-medium text-sm px-4 py-2.5 rounded-full hover:bg-indigo-50 transition-colors border border-transparent hover:border-indigo-100"
              >
                <Plus size={18} />
                新建课程
              </button>
              
              <div className="w-px h-6 bg-slate-200 mx-1"></div>

              <div className="flex items-center gap-4 bg-white px-2 py-2 rounded-full border border-indigo-100 shadow-sm ml-1">
                {isRecording && (
                  <div className="flex items-center gap-2 text-rose-500 font-mono text-sm font-bold px-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.6)]"></span>
                    {formatTime(recordingTime)}
                  </div>
                )}
                
                {!isRecording ? (
                  <button
                    onClick={startRecording}
                    disabled={isProcessing}
                    className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-400 text-white px-6 py-2.5 rounded-full text-sm font-semibold transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5"
                  >
                    <Mic size={18} />
                    开始录音
                  </button>
                ) : (
                  <button
                    onClick={stopRecording}
                    className="flex items-center gap-2 bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white px-6 py-2.5 rounded-full text-sm font-semibold transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5"
                  >
                    <Square size={16} className="fill-current" />
                    停止并生成笔记
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {appMode === 'classroom' ? (
          <>
            {/* Left Column: Status & Transcript */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          {/* Status Card */}
          <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/50 p-6 shadow-xl shadow-indigo-100/50 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-100 rounded-full blur-3xl -mr-10 -mt-10 opacity-50 pointer-events-none"></div>
            
            <h2 className="text-sm font-bold text-indigo-900 uppercase tracking-wider mb-4 flex items-center gap-2 relative z-10">
              <ActivityIcon isRecording={isRecording} isProcessing={isProcessing} />
              当前状态
            </h2>
            
            <div className="relative z-10">
              {error ? (
                <div className="bg-rose-50 text-rose-700 p-4 rounded-2xl text-sm flex items-start gap-3 border border-rose-100">
                  <AlertCircle size={18} className="shrink-0 mt-0.5" />
                  <p>{error}</p>
                </div>
              ) : isProcessing ? (
                <div className="flex flex-col items-center justify-center py-10 text-slate-500">
                  <div className="relative mb-6">
                    <div className="absolute inset-0 bg-indigo-200 rounded-full blur animate-pulse"></div>
                    <Loader2 size={40} className="animate-spin text-indigo-600 relative z-10" />
                  </div>
                  <p className="font-bold text-indigo-900">{processingStatus}</p>
                  <p className="text-xs mt-2 text-center text-slate-500 max-w-[200px]">AI 正在努力理解教授的口音，请稍候...</p>
                </div>
              ) : isRecording ? (
                <div className="flex flex-col items-center justify-center py-10">
                  <div className="w-20 h-20 bg-rose-100 text-rose-500 rounded-full flex items-center justify-center mb-6 animate-pulse shadow-[0_0_30px_rgba(244,63,94,0.3)]">
                    <Mic size={40} />
                  </div>
                  <p className="font-bold text-rose-600 text-lg">正在录制课堂音频...</p>
                  <p className="text-xs text-slate-500 mt-2">请确保麦克风能清晰收到教授的声音</p>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                  <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-6">
                    <Mic size={40} className="opacity-40" />
                  </div>
                  <p className="text-sm text-center font-medium text-slate-600">准备就绪</p>
                  <p className="text-xs text-center mt-2 max-w-[220px]">点击右上角的“开始录音”按钮，记录这节课的精华内容。</p>
                </div>
              )}
            </div>

            {/* PDF Upload Section */}
            {!isRecording && !isProcessing && (
              <div className="mt-6 pt-6 border-t border-slate-100/50 relative z-10">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">课前准备 (可选)</h3>
                {pdf ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between bg-indigo-50/50 border border-indigo-100 p-3 rounded-xl">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <FileIcon size={16} className="text-indigo-500 shrink-0" />
                        <span className="text-sm font-medium text-indigo-900 truncate">{pdf.name}</span>
                        {pdf.isExtracting && <Loader2 size={14} className="animate-spin text-indigo-500" />}
                      </div>
                      <button onClick={() => setPdf(null)} className="text-slate-400 hover:text-rose-500 p-1 rounded-md hover:bg-rose-50 transition-colors shrink-0">
                        <X size={16} />
                      </button>
                    </div>
                    {!pdf.isExtracting && (
                      <div className="bg-white rounded-xl border border-indigo-100 overflow-hidden">
                        <div className="px-3 py-2 bg-indigo-50/50 border-b border-indigo-100 text-xs font-medium text-indigo-900 flex justify-between items-center">
                          <span>编辑提取的课件内容</span>
                          <span className="text-slate-500 font-normal">AI 将基于此内容生成教程</span>
                        </div>
                        <SimpleMdeReact
                          value={pdf.text}
                          onChange={(value) => setPdf(prev => prev ? { ...prev, text: value } : null)}
                          options={{
                            spellChecker: false,
                            status: false,
                            toolbar: ["bold", "italic", "heading", "|", "quote", "unordered-list", "ordered-list", "|", "preview"],
                            minHeight: "150px",
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-indigo-200 rounded-xl hover:bg-indigo-50/50 hover:border-indigo-300 transition-colors cursor-pointer group">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <FileUp size={20} className="text-indigo-400 group-hover:text-indigo-500 mb-2" />
                      <p className="text-xs text-slate-500 font-medium">点击导入 PDF 课件</p>
                    </div>
                    <input type="file" className="hidden" accept="application/pdf" onChange={handleFileUpload} />
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Transcript Preview */}
          {(transcript || isProcessing) && (
            <div className="bg-white/80 backdrop-blur-sm rounded-3xl border border-white/50 shadow-xl shadow-indigo-100/50 flex flex-col flex-1 min-h-[300px] overflow-hidden">
              <div className="px-6 py-4 border-b border-indigo-50 bg-indigo-50/30 flex items-center gap-2">
                <FileText size={18} className="text-indigo-500" />
                <h2 className="text-sm font-bold text-indigo-900">中文翻译转录</h2>
              </div>
              <div className="p-6 overflow-y-auto flex-1">
                {transcript ? (
                  <div className="prose prose-sm prose-slate max-w-none">
                    <p className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">{transcript}</p>
                  </div>
                ) : (
                  <div className="h-full flex items-center justify-center text-indigo-300 text-sm font-medium animate-pulse">
                    等待转录完成...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Generated Tutorial & QA */}
        <div className="lg:col-span-8 bg-white/90 backdrop-blur-md rounded-3xl border border-white/50 shadow-2xl shadow-indigo-200/40 flex flex-col overflow-hidden min-h-[600px]">
          <div className="px-6 py-4 border-b border-slate-100 bg-white flex items-center justify-between sticky top-0 z-10">
            <div className="flex items-center gap-6">
              <button 
                onClick={() => setActiveView('tutorial')}
                className={`flex items-center gap-2 text-sm font-bold pb-1 border-b-2 transition-colors ${activeView === 'tutorial' ? 'border-indigo-600 text-indigo-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
              >
                <Sparkles size={18} className={activeView === 'tutorial' ? "text-purple-500" : ""} />
                AI 智能保姆级教程
              </button>
              <button 
                onClick={() => setActiveView('qa')}
                className={`flex items-center gap-2 text-sm font-bold pb-1 border-b-2 transition-colors ${activeView === 'qa' ? 'border-indigo-600 text-indigo-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
              >
                <MessageSquare size={18} className={activeView === 'qa' ? "text-indigo-500" : ""} />
                互动答疑
              </button>
            </div>
            
            <div className="flex items-center gap-3">
              {lastSaved && tutorial && (
                <span className="text-xs text-emerald-500 font-medium flex items-center gap-1 bg-emerald-50 px-2 py-1 rounded-md">
                  <CheckCircle2 size={14} /> 已自动保存
                </span>
              )}
              {tutorial && (
                <>
                  <button
                    onClick={clearData}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors bg-slate-50 hover:bg-rose-50 px-3 py-2 rounded-xl"
                    title="清空当前数据"
                  >
                    <Trash2 size={14} />
                    清空
                  </button>
                  <button
                    onClick={downloadTutorial}
                    className="flex items-center gap-1.5 text-xs font-semibold text-white transition-all bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl shadow-sm hover:shadow"
                  >
                    <Download size={14} />
                    下载 Markdown
                  </button>
                </>
              )}
            </div>
          </div>
          
          <div className="flex-1 overflow-hidden flex flex-col bg-slate-50/30">
            {activeView === 'tutorial' ? (
              <div className="p-8 overflow-y-auto flex-1">
                {tutorial ? (
                  <div className="max-w-3xl mx-auto">
                    <MarkdownRenderer content={tutorial} />
                  </div>
                ) : isProcessing ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-6">
                    <div className="w-full max-w-lg space-y-4 opacity-50">
                      <div className="h-6 bg-indigo-100 rounded-lg animate-pulse w-3/4"></div>
                      <div className="h-32 bg-indigo-50 rounded-xl animate-pulse w-full mt-6"></div>
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-full mt-8"></div>
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-5/6"></div>
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-full"></div>
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-2/3"></div>
                    </div>
                    <p className="text-sm font-medium text-indigo-400 mt-8 flex items-center gap-2">
                      <Sparkles size={16} className="animate-spin-slow" />
                      正在为您梳理知识点、绘制思维导图...
                    </p>
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400">
                    <div className="w-24 h-24 bg-gradient-to-br from-indigo-50 to-purple-50 rounded-3xl flex items-center justify-center mb-6 border border-indigo-100 shadow-inner">
                      <BookOpen size={40} className="text-indigo-300" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-700 mb-2">您的专属课堂笔记</h3>
                    <p className="text-sm text-center max-w-md text-slate-500 leading-relaxed">
                      录制结束后，AI 会自动将英文授课内容翻译为中文，并为您生成包含<strong className="text-indigo-600">思维导图</strong>、<strong className="text-indigo-600">中英对照</strong>和<strong className="text-indigo-600">保姆级解析</strong>的详细教程。
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400">
                      <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center mb-4 border border-indigo-100">
                        <MessageSquare size={32} className="text-indigo-300" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-700 mb-2">哪里没听懂？随时问我</h3>
                      <p className="text-sm text-center max-w-md leading-relaxed">
                        比如您可以问：<br/>
                        <span className="text-indigo-500 font-medium">“能用 Grab 的例子给我解释一下沉没成本吗？”</span><br/>
                        <span className="text-indigo-500 font-medium">“马来西亚的通货膨胀对中小企业有什么影响？”</span>
                      </p>
                    </div>
                  ) : (
                    messages.map(msg => (
                      <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm ${msg.role === 'user' ? 'bg-indigo-100 text-indigo-600' : 'bg-gradient-to-br from-purple-500 to-indigo-600 text-white'}`}>
                          {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                        </div>
                        <div className={`max-w-[85%] rounded-2xl p-4 ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm shadow-md shadow-indigo-200' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'}`}>
                          {msg.role === 'user' ? (
                            <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                          ) : (
                            <div className="prose prose-sm max-w-none prose-p:leading-relaxed prose-headings:text-slate-800 prose-a:text-indigo-600">
                              <MarkdownRenderer content={msg.content} />
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  {isAsking && (
                    <div className="flex gap-4">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Bot size={16} />
                      </div>
                      <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm p-4 shadow-sm flex items-center gap-3">
                        <Loader2 size={16} className="animate-spin text-indigo-500" />
                        <span className="text-sm font-medium text-slate-500">导师正在结合大马实际情况思考中...</span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
                <div className="p-4 bg-white border-t border-slate-100">
                  <div className="flex gap-3 max-w-4xl mx-auto">
                    <input 
                      type="text" 
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
                      placeholder="输入你不懂的知识点，让导师用大马案例为你解答..."
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all shadow-inner"
                    />
                    <button 
                      onClick={handleAsk}
                      disabled={!question.trim() || isAsking}
                      className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-400 text-white px-6 rounded-xl flex items-center justify-center transition-all shadow-md hover:shadow-lg disabled:shadow-none"
                    >
                      <Send size={18} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        </>
        ) : (
          <>
            {/* Review Mode UI */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              {/* Review Controls */}
              <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/50 p-6 shadow-xl shadow-indigo-100/50 relative overflow-hidden">
                <h2 className="text-sm font-bold text-indigo-900 uppercase tracking-wider mb-4 flex items-center gap-2 relative z-10">
                  <Target size={18} className="text-indigo-500" />
                  复习工具箱
                </h2>
                
                <div className="space-y-4 relative z-10">
                  <div className="flex flex-col gap-2">
                    <button 
                      onClick={() => setReviewTab('explain')}
                      className={`text-left px-4 py-3 rounded-xl text-sm font-medium transition-all ${reviewTab === 'explain' ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 hover:bg-indigo-50'}`}
                    >
                      <div className="flex items-center gap-2"><FileText size={16} /> 题库解析</div>
                      <p className={`text-xs mt-1 ${reviewTab === 'explain' ? 'text-indigo-100' : 'text-slate-400'}`}>导入PDF题库，获取详细解析</p>
                    </button>
                    <button 
                      onClick={() => setReviewTab('analyze')}
                      className={`text-left px-4 py-3 rounded-xl text-sm font-medium transition-all ${reviewTab === 'analyze' ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 hover:bg-indigo-50'}`}
                    >
                      <div className="flex items-center gap-2"><BrainCircuit size={16} /> 考点预测</div>
                      <p className={`text-xs mt-1 ${reviewTab === 'analyze' ? 'text-indigo-100' : 'text-slate-400'}`}>分析历史课程，生成复习指南</p>
                    </button>
                    <button 
                      onClick={() => setReviewTab('mock')}
                      className={`text-left px-4 py-3 rounded-xl text-sm font-medium transition-all ${reviewTab === 'mock' ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 hover:bg-indigo-50'}`}
                    >
                      <div className="flex items-center gap-2"><PenTool size={16} /> 模拟试卷</div>
                      <p className={`text-xs mt-1 ${reviewTab === 'mock' ? 'text-indigo-100' : 'text-slate-400'}`}>生成大马商业背景模拟卷</p>
                    </button>
                  </div>
                </div>
              </div>

              {/* Dynamic Input Section based on selected tab */}
              <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/50 p-6 shadow-xl shadow-indigo-100/50">
                {(reviewTab === 'explain' || reviewTab === 'mock') && (
                  <div className="mb-6">
                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                      {reviewTab === 'explain' ? '上传题库 PDF' : '上传参考试卷 (可选)'}
                    </h3>
                    {reviewPdf ? (
                      <div className="flex items-center justify-between bg-indigo-50/50 border border-indigo-100 p-3 rounded-xl">
                        <div className="flex items-center gap-2 overflow-hidden">
                          <FileIcon size={16} className="text-indigo-500 shrink-0" />
                          <span className="text-sm font-medium text-indigo-900 truncate">{reviewPdf.name}</span>
                        </div>
                        <button onClick={() => setReviewPdf(null)} className="text-slate-400 hover:text-rose-500 p-1 rounded-md hover:bg-rose-50 transition-colors shrink-0">
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-indigo-200 rounded-xl hover:bg-indigo-50/50 hover:border-indigo-300 transition-colors cursor-pointer group">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <FileUp size={20} className="text-indigo-400 group-hover:text-indigo-500 mb-2" />
                          <p className="text-xs text-slate-500 font-medium">点击导入 PDF</p>
                        </div>
                        <input type="file" className="hidden" accept="application/pdf" onChange={handleReviewFileUpload} />
                      </label>
                    )}
                  </div>
                )}

                {(reviewTab === 'analyze' || reviewTab === 'mock') && (
                  <div>
                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                      选择历史课程 ({selectedSessions.length})
                    </h3>
                    <div className="max-h-48 overflow-y-auto space-y-2 pr-2">
                      {sessions.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-4">暂无历史课程</p>
                      ) : (
                        sessions.map(session => (
                          <div 
                            key={session.id}
                            onClick={() => toggleSessionSelection(session.id)}
                            className={`p-3 rounded-xl border cursor-pointer transition-all text-sm flex items-center gap-2 ${selectedSessions.includes(session.id) ? 'bg-indigo-50 border-indigo-300 text-indigo-900' : 'bg-white border-slate-100 text-slate-600 hover:border-indigo-200'}`}
                          >
                            <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${selectedSessions.includes(session.id) ? 'bg-indigo-500 border-indigo-500 text-white' : 'border-slate-300'}`}>
                              {selectedSessions.includes(session.id) && <CheckCircle2 size={12} />}
                            </div>
                            <span className="truncate">{session.title}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-6 pt-6 border-t border-slate-100">
                  {error && (
                    <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs flex items-start gap-2 border border-rose-100 mb-4">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <p>{error}</p>
                    </div>
                  )}
                  
                  <button
                    onClick={() => {
                      if (reviewTab === 'explain') handleExplainQuestions();
                      else if (reviewTab === 'analyze') handleAnalyzeTranscripts();
                      else if (reviewTab === 'mock') handleGenerateMockExam();
                    }}
                    disabled={isReviewProcessing}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-400 text-white px-6 py-3 rounded-xl text-sm font-semibold transition-all shadow-md hover:shadow-lg disabled:shadow-none"
                  >
                    {isReviewProcessing ? (
                      <><Loader2 size={16} className="animate-spin" /> 处理中...</>
                    ) : (
                      <>开始{reviewTab === 'explain' ? '解析' : reviewTab === 'analyze' ? '分析' : '生成'}</>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Review Results & QA */}
            <div className="lg:col-span-8 bg-white/90 backdrop-blur-md rounded-3xl border border-white/50 shadow-2xl shadow-indigo-200/40 flex flex-col overflow-hidden min-h-[600px]">
              <div className="px-6 py-4 border-b border-slate-100 bg-white flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-6">
                  <button 
                    onClick={() => setActiveReviewView('content')}
                    className={`flex items-center gap-2 text-sm font-bold pb-1 border-b-2 transition-colors ${activeReviewView === 'content' ? 'border-indigo-600 text-indigo-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                  >
                    <BookOpen size={18} className={activeReviewView === 'content' ? "text-purple-500" : ""} />
                    复习内容
                  </button>
                  <button 
                    onClick={() => setActiveReviewView('qa')}
                    className={`flex items-center gap-2 text-sm font-bold pb-1 border-b-2 transition-colors ${activeReviewView === 'qa' ? 'border-indigo-600 text-indigo-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                  >
                    <MessageSquare size={18} className={activeReviewView === 'qa' ? "text-indigo-500" : ""} />
                    复习答疑
                  </button>
                </div>
              </div>
              
              <div className="flex-1 overflow-hidden flex flex-col bg-slate-50/30">
                {activeReviewView === 'content' ? (
                  <div className="p-8 overflow-y-auto flex-1">
                    {reviewResult ? (
                      <div className="max-w-3xl mx-auto">
                        <MarkdownRenderer content={reviewResult} />
                      </div>
                    ) : isReviewProcessing ? (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-6">
                        <div className="relative mb-6">
                          <div className="absolute inset-0 bg-indigo-200 rounded-full blur animate-pulse"></div>
                          <Loader2 size={40} className="animate-spin text-indigo-600 relative z-10" />
                        </div>
                        <p className="text-sm font-medium text-indigo-600">{reviewStatus}</p>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400">
                        <div className="w-24 h-24 bg-gradient-to-br from-indigo-50 to-purple-50 rounded-3xl flex items-center justify-center mb-6 border border-indigo-100 shadow-inner">
                          <Target size={40} className="text-indigo-300" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-700 mb-2">期末冲刺复习</h3>
                        <p className="text-sm text-center max-w-md text-slate-500 leading-relaxed">
                          在左侧选择复习工具。您可以导入题库获取解析，分析历史课程预测考点，或生成模拟试卷进行自测。
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col h-full">
                    <div className="flex-1 overflow-y-auto p-6 space-y-6">
                      {reviewMessages.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-slate-400">
                          <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center mb-4 border border-indigo-100">
                            <MessageSquare size={32} className="text-indigo-300" />
                          </div>
                          <h3 className="text-lg font-bold text-slate-700 mb-2">针对复习内容的答疑</h3>
                          <p className="text-sm text-center max-w-md leading-relaxed">
                            对生成的解析、考点或试卷有疑问？随时问我！
                          </p>
                        </div>
                      ) : (
                        reviewMessages.map(msg => (
                          <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm ${msg.role === 'user' ? 'bg-indigo-100 text-indigo-600' : 'bg-gradient-to-br from-purple-500 to-indigo-600 text-white'}`}>
                              {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                            </div>
                            <div className={`max-w-[85%] rounded-2xl p-4 ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm shadow-md shadow-indigo-200' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'}`}>
                              {msg.role === 'user' ? (
                                <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                              ) : (
                                <div className="prose prose-sm max-w-none prose-p:leading-relaxed prose-headings:text-slate-800 prose-a:text-indigo-600">
                                  <MarkdownRenderer content={msg.content} />
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                      {isReviewProcessing && (
                        <div className="flex gap-4">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                            <Bot size={16} />
                          </div>
                          <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm p-4 shadow-sm flex items-center gap-3">
                            <Loader2 size={16} className="animate-spin text-indigo-500" />
                            <span className="text-sm font-medium text-slate-500">小金正在思考中...</span>
                          </div>
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>
                    <div className="p-4 bg-white border-t border-slate-100">
                      <div className="flex gap-3 max-w-4xl mx-auto">
                        <input 
                          type="text" 
                          value={reviewQuestion}
                          onChange={(e) => setReviewQuestion(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleReviewAsk()}
                          placeholder="输入你的问题..."
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all shadow-inner"
                        />
                        <button 
                          onClick={handleReviewAsk}
                          disabled={!reviewQuestion.trim() || isReviewProcessing}
                          className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-400 text-white px-6 rounded-xl flex items-center justify-center transition-all shadow-md hover:shadow-lg disabled:shadow-none"
                        >
                          <Send size={18} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* History Drawer */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm" onClick={() => setShowHistory(false)}></div>
          <div className="relative w-full max-w-sm bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-left duration-300">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <History size={20} className="text-indigo-600" />
                历史课程
              </h2>
              <button onClick={() => setShowHistory(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/30">
              {sessions.length === 0 ? (
                <div className="text-center text-slate-400 py-10 text-sm">暂无历史记录</div>
              ) : (
                sessions.map(session => (
                  <div 
                    key={session.id} 
                    onClick={() => loadSession(session)}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all group ${session.id === currentSessionId ? 'bg-indigo-50 border-indigo-200 shadow-sm' : 'bg-white border-slate-100 hover:border-indigo-200 hover:shadow-md'}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-sm text-slate-800 line-clamp-2 leading-snug">{session.title}</h3>
                      <button onClick={(e) => deleteSession(e, session.id)} className="text-slate-300 hover:text-rose-500 p-1 rounded-md hover:bg-rose-50 opacity-0 group-hover:opacity-100 transition-all shrink-0">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>{new Date(session.date).toLocaleDateString()} {new Date(session.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      {session.pdfName && <span className="flex items-center gap-1 text-indigo-500 bg-indigo-50 px-1.5 py-0.5 rounded"><FileIcon size={10}/> 课件</span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ActivityIcon({ isRecording, isProcessing }: { isRecording: boolean; isProcessing: boolean }) {
  if (isRecording) {
    return <span className="relative flex h-3 w-3">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
      <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
    </span>;
  }
  if (isProcessing) {
    return <span className="relative flex h-3 w-3">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
      <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
    </span>;
  }
  return <span className="relative inline-flex rounded-full h-3 w-3 bg-slate-300"></span>;
}
