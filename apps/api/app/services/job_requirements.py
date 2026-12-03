from app.schemas.job_analysis import JobExtraction
from app.schemas.job_requirement import JobRequirementRead


def build_requirements(
    extraction: JobExtraction,
) -> list[JobRequirementRead]:
    """把岗位解析中的条件转换为带编号的清单。"""

    requirements: list[JobRequirementRead] = []

    # 第一版使用完整条件描述，保留“至少”“或者”等限定词。
    groups = [
        ("core", extraction.core_requirements),
        ("bonus", extraction.bonus_requirements),
    ]

    for category, descriptions in groups:
        seen: set[str] = set()
        number = 0

        for description in descriptions:
            text = description.strip()

            # 跳过空白和同一分类中完全重复的条件。
            if not text or text in seen:
                continue

            seen.add(text)
            number += 1

            requirements.append(
                JobRequirementRead(
                    id=f"{category}-{number}",
                    category=category,
                    description=text,
                )
            )

    return requirements