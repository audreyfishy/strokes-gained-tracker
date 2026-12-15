import { useState, type FormEvent, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import './Feedback.css';

interface FeedbackFormData {
  type: 'bug' | 'improvement' | 'other';
  title: string;
  description: string;
}

export default function Feedback() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<FeedbackFormData>({
    type: 'bug',
    title: '',
    description: '',
  });
  const [screenshots, setScreenshots] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Gmail limits: 25MB total, we use 20MB for safety margin
  const MAX_FILES = 5;
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB per file
  const MAX_TOTAL_SIZE = 20 * 1024 * 1024; // 20MB total

  const handleInputChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);

    // Validate number of files
    if (files.length + screenshots.length > MAX_FILES) {
      toast.error(`最大${MAX_FILES}枚までアップロードできます`);
      return;
    }

    // Calculate current total size
    const currentTotalSize = screenshots.reduce((sum, f) => sum + f.size, 0);

    // Validate file sizes and types
    const validFiles: File[] = [];
    let newTotalSize = currentTotalSize;

    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`${file.name} は10MBを超えています`);
        continue;
      }
      if (!file.type.startsWith('image/')) {
        toast.error(`${file.name} は画像ファイルではありません`);
        continue;
      }
      if (newTotalSize + file.size > MAX_TOTAL_SIZE) {
        toast.error('合計ファイルサイズが20MBを超えています');
        break;
      }
      newTotalSize += file.size;
      validFiles.push(file);
    }

    setScreenshots(prev => [...prev, ...validFiles].slice(0, MAX_FILES));
  };

  const removeScreenshot = (index: number) => {
    setScreenshots(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!formData.title.trim()) {
      toast.error('タイトルを入力してください');
      return;
    }

    if (!formData.description.trim()) {
      toast.error('詳細を入力してください');
      return;
    }

    setIsSubmitting(true);

    try {
      const submitData = new FormData();
      submitData.append('feedback_type', formData.type);
      submitData.append('title', formData.title);
      submitData.append('description', formData.description);

      screenshots.forEach((file) => {
        submitData.append('screenshots', file);
      });

      await apiClient.post('/feedback', submitData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      toast.success('フィードバックを送信しました。ありがとうございます！');
      navigate('/app');
    } catch (error: any) {
      console.error('Failed to submit feedback:', error);
      toast.error(error.response?.data?.detail || 'フィードバックの送信に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const typeOptions = [
    { value: 'bug', icon: 'bi-bug', label: 'バグ報告', description: 'アプリの不具合やエラーを報告' },
    { value: 'improvement', icon: 'bi-lightbulb', label: '改善要望', description: '新機能や改善のご提案' },
    { value: 'other', icon: 'bi-pencil-square', label: 'その他', description: 'その他のご意見・ご感想' },
  ];

  return (
    <div className="feedback-page">
      <div className="feedback-container">
        <header className="feedback-header">
          <button className="back-btn" onClick={() => navigate(-1)}>
            <i className="bi bi-chevron-left"></i>
            <span>戻る</span>
          </button>
          <h1>フィードバック</h1>
        </header>

        <div className="feedback-intro">
          <p>
            SG Trackerをより良くするために、バグ報告や改善要望をお寄せください。
            いただいたフィードバックは開発チームが確認し、今後の改善に活かします。
          </p>
        </div>

        <form className="feedback-form" onSubmit={handleSubmit}>
          {/* Type Selection */}
          <div className="form-group">
            <label className="form-label">種類</label>
            <div className="type-options">
              {typeOptions.map(option => (
                <label
                  key={option.value}
                  className={`type-option ${formData.type === option.value ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="type"
                    value={option.value}
                    checked={formData.type === option.value}
                    onChange={handleInputChange}
                  />
                  <span className="type-option-label">
                    <i className={`bi ${option.icon}`}></i>
                    {option.label}
                  </span>
                  <span className="type-option-description">{option.description}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Title */}
          <div className="form-group">
            <label className="form-label" htmlFor="title">
              タイトル <span className="required">*</span>
            </label>
            <input
              type="text"
              id="title"
              name="title"
              value={formData.title}
              onChange={handleInputChange}
              placeholder="簡潔にまとめてください"
              maxLength={200}
              required
            />
            <span className="char-count">{formData.title.length}/200</span>
          </div>

          {/* Description */}
          <div className="form-group">
            <label className="form-label" htmlFor="description">
              詳細 <span className="required">*</span>
            </label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              placeholder="できるだけ詳しく記載してください。バグの場合は再現手順も教えていただけると助かります。"
              rows={8}
              maxLength={5000}
              required
            />
            <span className="char-count">{formData.description.length}/5000</span>
          </div>

          {/* Screenshots */}
          <div className="form-group">
            <label className="form-label">
              スクリーンショット <span className="optional">(任意)</span>
            </label>
            <p className="form-hint">最大5枚、各10MB（合計20MB）までアップロードできます</p>

            <div className="screenshot-upload">
              {screenshots.length < MAX_FILES && (
                <label className="upload-button">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />
                  <i className="bi bi-image"></i>
                  <span>画像を追加</span>
                </label>
              )}

              {screenshots.length > 0 && (
                <div className="screenshot-previews">
                  {screenshots.map((file, index) => (
                    <div key={index} className="screenshot-preview">
                      <img src={URL.createObjectURL(file)} alt={`Screenshot ${index + 1}`} />
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeScreenshot(index)}
                      >
                        <i className="bi bi-x"></i>
                      </button>
                      <span className="file-name">{file.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <div className="form-actions">
            <button
              type="submit"
              className="submit-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <i className="bi bi-arrow-repeat spin"></i>
                  <span>送信中...</span>
                </>
              ) : (
                <>
                  <i className="bi bi-send"></i>
                  <span>フィードバックを送信</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
