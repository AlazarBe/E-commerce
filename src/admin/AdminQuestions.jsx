
import { useContext, useState } from "react";
import {
    ADMIN_PRIMARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { QuestionContext } from "../contexts/questionContext";
import { ProductContext } from "../contexts/productContext";
import ProductImage from "../components/ProductImage";

function AdminQuestions() {
    const { products } = useContext(ProductContext);
    const { questions, answerQuestion } = useContext(QuestionContext);
    const [answers, setAnswers] = useState({});

    const handleSubmit = (id) => {
        if (!answers[id]?.trim()) return;

        answerQuestion(id, answers[id].trim());

        setAnswers((prev) => ({
            ...prev,
            [id]: "",
        }));
    };

    return (
        <div className="admin-questions w-full min-w-0">
            <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
                <div className="header-text-group min-w-0 flex-1">
                    <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Customer Questions</h1>
                    <p className="m-0 text-sm text-gray-500">Respond to product questions from your customers.</p>
                </div>
                <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
                    {questions.length} {questions.length === 1 ? "question" : "questions"}
                </span>
            </div>

            {questions.length === 0 ? (
                <div className="admin-empty-products px-6 py-[60px] text-center">
                    <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">💬</span>
                    <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No questions yet</h3>
                    <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">Customer questions about your products will appear here.</p>
                </div>
            ) : (
                <div className="admin-questions-grid grid grid-cols-[repeat(auto-fit,minmax(min(100%,390px),1fr))] gap-[18px]">
                    {questions.map((question) => {
                        const product = products.find(
                            (item) =>
                                item &&
                                item.id != null &&
                                question?.productId != null &&
                                String(item.id) === String(question.productId)
                        );
                        const answerId = `question-answer-${question.id}`;

                        return (
                            <article key={question.id} className="admin-question-card m-0 flex flex-col gap-4 rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_4px_16px_rgba(15,23,42,0.04)] max-[480px]:px-[18px]">
                                <div className="admin-question-header flex items-start justify-between gap-3">
                                    <div>
                                        <h2 className="m-0 mb-1.5 text-base font-bold text-slate-900">{question.userName || "Customer"}</h2>
                                        <span className={`admin-question-state inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800${question.answer ? " is-answered border-emerald-200 bg-emerald-50 text-emerald-700" : ""}`}>
                                            {question.answer ? "Answered" : "Needs a response"}
                                        </span>
                                    </div>
                                </div>

                                <div className="admin-question-product flex items-center gap-3 rounded-[10px] border border-slate-200 bg-slate-50 p-[10px]">
                                    <ProductImage
                                        src={product?.image}
                                        alt={product?.name || "Product"}
                                        className="admin-question-product-image product-image-surface h-[54px] w-[54px] shrink-0 rounded-lg bg-white object-cover"
                                    />
                                    <div className="grid gap-[3px]">
                                        <span className="admin-question-product-label block text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Product</span>
                                        <strong className="text-[13px] text-slate-800">{product ? product.name : "Product not found"}</strong>
                                    </div>
                                </div>

                                <div className="admin-question-message rounded-[10px] bg-slate-50 px-[14px] py-[13px]">
                                    <span className="admin-question-product-label block text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Customer question</span>
                                    <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-slate-700 [overflow-wrap:anywhere]">{question.question}</p>
                                </div>

                                {question.answer && (
                                    <div className="admin-question-answer rounded-[10px] border border-emerald-200 bg-green-50 px-[14px] py-[13px]">
                                        <strong className="text-xs text-emerald-700">Current answer</strong>
                                        <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-slate-700 [overflow-wrap:anywhere]">{question.answer}</p>
                                    </div>
                                )}

                                <div className="admin-question-reply grid gap-2">
                                    <label className="text-[13px] font-bold text-slate-700" htmlFor={answerId}>
                                        {question.answer ? "Update response" : "Write a response"}
                                    </label>
                                    <textarea
                                        className="box-border min-h-[100px] w-full m-0 rounded-[9px] border border-slate-300 bg-white p-3 font-sans text-sm text-slate-900 focus-visible:border-blue-500 focus-visible:outline-2 focus-visible:outline-blue-500"
                                        id={answerId}
                                        value={answers[question.id] || ""}
                                        onChange={(e) =>
                                            setAnswers((prev) => ({
                                                ...prev,
                                                [question.id]: e.target.value,
                                            }))
                                        }
                                        placeholder="Write your answer..."
                                    />
                                    <div className="admin-question-actions flex justify-end">
                                        <button
                                            type="button"
                                            className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES} disabled:cursor-not-allowed disabled:opacity-55`}
                                            disabled={!answers[question.id]?.trim()}
                                            onClick={() => handleSubmit(question.id)}
                                        >
                                            {question.answer ? "Update Answer" : "Submit Answer"}
                                        </button>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default AdminQuestions;
